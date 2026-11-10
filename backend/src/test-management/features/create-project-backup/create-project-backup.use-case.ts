import { Injectable } from '@nestjs/common';
import type { ProjectBackupRecord } from '@testsaurus/shared';
import { ProjectBackupCreation } from '../../domain/backup/project-backup-creation';

@Injectable()
export class CreateProjectBackupUseCase {
  constructor(private readonly creation: ProjectBackupCreation) {}

  execute(input: { projectId: number }): Promise<ProjectBackupRecord> {
    return this.creation.create(input.projectId, 'manual');
  }
}
