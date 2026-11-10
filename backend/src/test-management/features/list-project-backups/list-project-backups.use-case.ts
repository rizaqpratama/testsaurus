import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ProjectBackupRecord } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { requireBackupProject } from '../../domain/backup/project-backup-project';
import { ProjectBackup } from '../../domain/project-backup.entity';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';

@Injectable()
export class ListProjectBackupsUseCase {
  constructor(
    @InjectRepository(ProjectBackup) private readonly backupRepo: Repository<ProjectBackup>,
    private readonly catalog: CatalogBackupFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
  ) {}

  async execute(input: { projectId: number }): Promise<ProjectBackupRecord[]> {
    const { projectId } = input;
    await requireBackupProject(this.catalog, this.transactions, projectId);
    return this.backupRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
  }
}
