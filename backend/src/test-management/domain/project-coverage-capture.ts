import { Injectable } from '@nestjs/common';
import { TEST_COVERAGE_DEFINITION_VERSION } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { ProjectTestCoverageSnapshot as Snapshot } from '../../coverage-reporting/project-test-coverage-snapshot.entity';
import { Project } from '../../projects/project.entity';
import { TestCase } from '../../test-cases/test-case.entity';
import { eligibleCoverageQuery, summarizeCoverage } from './coverage-summary';

@Injectable()
export class ProjectCoverageCapture {
  constructor(private readonly db: DataSource) {}

  async capture(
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
      if (await snapshots.exists({ where: { projectId, captureDate, definitionVersion: TEST_COVERAGE_DEFINITION_VERSION } }))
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
}
