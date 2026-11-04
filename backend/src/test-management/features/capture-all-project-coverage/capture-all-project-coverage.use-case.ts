import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project } from '../../../projects/project.entity';
import { ProjectCoverageCapture } from '../../domain/project-coverage-capture';

@Injectable()
export class CaptureAllProjectCoverageUseCase {
  private readonly logger = new Logger('CoverageReportingService');
  constructor(@InjectRepository(Project) private readonly projects: Repository<Project>, private readonly capture: ProjectCoverageCapture) {}

  async execute(input: { now?: Date }) {
    const { now } = input;
    const startedAt = now ?? new Date();
    const projectIds = (await this.projects.find({ select: ['id'] })).map(
      (p) => p.id,
    );
    let created = 0,
      existing = 0;
    const failures: Array<{ projectId: number; message: string }> = [];
    for (const projectId of projectIds) {
      try {
        const result = await this.capture.capture(projectId, now);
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
