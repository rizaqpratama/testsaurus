import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ProjectBackupRecord } from '@testsaurus/shared';
import { randomUUID } from 'crypto';
import { Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { StorageService } from '../../../platform/public/storage.service';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';
import { ProjectBackup } from '../project-backup.entity';
import { ProjectBackupArchive } from './project-backup-archive';
import { requireBackupProject } from './project-backup-project';

/**
 * Creates a backup record and its archive object. A manual request and the
 * scheduled executor both go through here, so the record lifecycle, object upload
 * and scheduled-retention cleanup cannot drift apart.
 */
@Injectable()
export class ProjectBackupCreation {
  private readonly logger = new Logger('ProjectBackupsService');

  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    private readonly catalog: CatalogBackupFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly storage: StorageService,
    private readonly archive: ProjectBackupArchive,
  ) {}

  async create(projectId: number, trigger: 'manual' | 'scheduled'): Promise<ProjectBackupRecord> {
    this.logger.log(`Backup start: projectId=${projectId}, trigger=${trigger}`);
    const project = await requireBackupProject(this.catalog, this.transactions, projectId);
    const record = await this.backupRepo.save(this.backupRepo.create({
      projectId,
      trigger,
      status: 'pending',
      filename: `${project.slug}-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`,
      storageKey: null,
      sizeBytes: null,
      checksumSha256: null,
      startedAt: new Date(),
      completedAt: null,
      errorSummary: null,
    }));
    this.logger.log(`Backup record created: backupId=${record.id}, projectId=${projectId}`);
    try {
      this.logger.log(`Backup zip build start: backupId=${record.id}`);
      const { buffer, checksum } = await this.archive.buildZip(projectId);
      this.logger.log(
        `Backup zip build complete: backupId=${record.id}, sizeBytes=${buffer.length}, checksumPrefix=${checksum.slice(0, 12)}`,
      );
      const storageKey = `project-backups/${projectId}/${randomUUID()}.zip`;
      this.logger.log(`Backup upload start: backupId=${record.id}, storageKey=${storageKey}`);
      await this.storage.upload(buffer, storageKey, 'application/zip');
      this.logger.log(`Backup upload complete: backupId=${record.id}, storageKey=${storageKey}`);
      Object.assign(record, {
        status: 'completed',
        storageKey,
        sizeBytes: buffer.length,
        checksumSha256: checksum,
        completedAt: new Date(),
        errorSummary: null,
      });
      const saved = await this.backupRepo.save(record);
      this.logger.log(`Backup status saved: backupId=${saved.id}, status=${saved.status}`);
      if (trigger === 'scheduled') {
        this.logger.log(`Scheduled backup cleanup start: projectId=${projectId}`);
        await this.cleanupScheduledBackups(projectId);
        this.logger.log(`Scheduled backup cleanup complete: projectId=${projectId}`);
      }
      this.logger.log(`Backup success: backupId=${saved.id}, projectId=${projectId}`);
      return saved;
    } catch (error: any) {
      Object.assign(record, {
        status: 'failed',
        completedAt: new Date(),
        errorSummary: error?.message ?? 'Backup failed',
      });
      await this.backupRepo.save(record);
      this.logger.error(
        `Backup failed: projectId=${projectId}, backupId=${record.id}, trigger=${trigger}, message=${error?.message ?? error}`,
        error?.stack,
      );
      throw error;
    }
  }

  private async cleanupScheduledBackups(projectId: number) {
    const count = this.getNumber('BACKUP_RETENTION_COUNT', 10);
    const days = this.getNumber('BACKUP_RETENTION_DAYS', 30);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const rows = await this.backupRepo.find({ where: { projectId, trigger: 'scheduled', status: 'completed' }, order: { completedAt: 'DESC' } });
    for (const [index, row] of rows.entries()) {
      if (index < count && (row.completedAt?.getTime() ?? Date.now()) >= cutoff) continue;
      if (row.storageKey) await this.storage.delete(row.storageKey).catch(() => undefined);
      await this.backupRepo.remove(row);
    }
  }

  private getNumber(name: string, fallback: number) {
    const parsed = Number(process.env[name]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
