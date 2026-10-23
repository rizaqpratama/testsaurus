import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { TEST_COVERAGE_DEFINITION_VERSION } from '@testsaurus/shared';
import { Project } from '../projects/project.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { ProjectTestCoverageSnapshot as Snapshot } from './project-test-coverage-snapshot.entity';
import { eligibleCoverageQuery, summarizeCoverage } from './coverage-summary';

export { summarizeCoverage } from './coverage-summary';

@Injectable()
export class CoverageReportingService {
  private readonly logger = new Logger(CoverageReportingService.name);
  constructor(
    private readonly db: DataSource,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
  ) {}

  async captureProject(
    projectId: number,
    now?: Date,
  ): Promise<'created' | 'existing'> {
    return this.db.transaction(async (manager) => {
      const project = await manager.getRepository(Project).findOne({
        where: { id: projectId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!project) throw new Error(`Project ${projectId} no longer exists`);
      const capturedAt = now ?? new Date();
      const captureDate = capturedAt.toISOString().slice(0, 10);
      const snapshots = manager.getRepository(Snapshot);
      // Older definitions remain historical evidence and must not block today's
      // first capture under the current definition.
      if (await snapshots.exists({
        where: { projectId, captureDate, definitionVersion: TEST_COVERAGE_DEFINITION_VERSION },
      }))
        return 'existing';
      // One grouped statement sees a consistent source population. A scenario outline
      // is one source TestCase row, irrespective of its example rows.
      const rows = await eligibleCoverageQuery(manager.getRepository(TestCase), projectId)
        .getRawMany<{ category: string | null; count: string }>();
      await snapshots.insert({
        projectId,
        captureDate,
        calculatedAt: capturedAt,
        definitionVersion: TEST_COVERAGE_DEFINITION_VERSION,
        source: 'test_cases',
        ...summarizeCoverage(rows),
      });
      return 'created';
    });
  }

  async captureAll(now?: Date) {
    const startedAt = now ?? new Date();
    const projectIds = (await this.projects.find({ select: ['id'] })).map(
      (p) => p.id,
    );
    let created = 0,
      existing = 0;
    const failures: Array<{ projectId: number; message: string }> = [];
    for (const projectId of projectIds) {
      try {
        const result = await this.captureProject(projectId, now);
        if (result === 'created') created++;
        else existing++;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        this.logger.error(
          `Coverage capture failed for project ${projectId}: ${message}`,
        );
        failures.push({ projectId, message });
      }
    }
    if (failures.length)
      throw new Error(
        `Coverage capture failed for ${failures.length} project(s): ${failures.map((f) => f.projectId).join(', ')}`,
      );
    return {
      startedAt: startedAt.toISOString(),
      projects: projectIds.length,
      created,
      existing,
    };
  }
}
