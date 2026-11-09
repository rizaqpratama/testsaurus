import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor, ExecutionContext } from '../../platform/public/task-executor.interface';
import { ProjectBackupCreation } from '../domain/backup/project-backup-creation';

@Injectable()
export class ProjectBackupExecutor implements TaskExecutor {
  readonly type = 'project-backup';
  private readonly logger = new Logger(ProjectBackupExecutor.name);

  constructor(private readonly creation: ProjectBackupCreation) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<void> {
    const { projectId } = payload as { projectId: number };
    if (!projectId || typeof projectId !== 'number') {
      throw new Error('Project backup payload must include a numeric projectId');
    }
    this.logger.log(`[${context.executionId}] Running scheduled backup for project ${projectId}`);
    await this.creation.create(projectId, 'scheduled');
  }
}
