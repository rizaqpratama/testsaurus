import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { ProjectBackup } from '../../domain/project-backup.entity';

@Injectable()
export class DeleteProjectBackupUseCase {
  private readonly logger = new Logger('ProjectBackupsService');

  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    private readonly storage: StorageService,
  ) {}

  async execute(input: { projectId: number; backupId: number }): Promise<{ deleted: true }> {
    const { projectId, backupId } = input;
    const backup = await this.backupRepo.findOne({ where: { id: backupId, projectId } });
    if (!backup) {
      throw new NotFoundException(`Backup #${backupId} not found`);
    }
    if (backup.storageKey) {
      await this.storage.delete(backup.storageKey).catch((error: any) => {
        this.logger.warn(
          `Backup storage cleanup warning: backupId=${backupId}, key=${backup.storageKey}, message=${error?.message ?? error}`,
        );
      });
    }
    await this.backupRepo.remove(backup);
    this.logger.log(`Backup deleted: projectId=${projectId}, backupId=${backupId}`);
    return { deleted: true };
  }
}
