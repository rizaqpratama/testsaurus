import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor, ExecutionContext } from '../../platform/public/task-executor.interface';
import { ProjectBackupsService } from './project-backups.service';

@Injectable()
export class ProjectBackupExecutor implements TaskExecutor {
  readonly type = 'project-backup';
  private readonly logger = new Logger(ProjectBackupExecutor.name);

  constructor(private readonly backupsService: ProjectBackupsService) {}

  async execute(payload: unknown, context: ExecutionContext): Promise<void> {
    const { projectId } = payload as { projectId: number };
    if (!projectId || typeof projectId !== 'number') {
      throw new Error('Project backup payload must include a numeric projectId');
    }
    this.logger.log(`[${context.executionId}] Running scheduled backup for project ${projectId}`);
    await this.backupsService.createBackup(projectId, 'scheduled');
  }
}
