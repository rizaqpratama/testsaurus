import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorageService } from '../../../platform/public/storage.service';
import { ProjectBackup } from '../../domain/project-backup.entity';

@Injectable()
export class DownloadProjectBackupUseCase {
  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    private readonly storage: StorageService,
  ) {}

  async execute(input: { projectId: number; backupId: number }) {
    const { projectId, backupId } = input;
    const backup = await this.backupRepo.findOne({ where: { id: backupId, projectId } });
    if (!backup?.storageKey || backup.status !== 'completed') {
      throw new NotFoundException(`Backup #${backupId} not found`);
    }
    const { body, contentLength } = await this.storage.getObjectStream(backup.storageKey);
    return { backup, stream: body, contentLength };
  }
}
