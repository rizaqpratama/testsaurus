import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { ProjectBackupRestoreResult } from '@testsaurus/shared';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ProjectBackupArchive } from '../../domain/backup/project-backup-archive';
import { requireBackupProject } from '../../domain/backup/project-backup-project';
import { ProjectBackupRestoreCoordinator } from '../../domain/backup/project-backup-restore';
import { ProjectBackupValidation } from '../../domain/backup/project-backup-validation';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';

@Injectable()
export class RestoreProjectBackupUseCase {
  constructor(
    private readonly catalog: CatalogBackupFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly archive: ProjectBackupArchive,
    private readonly validation: ProjectBackupValidation,
    private readonly coordinator: ProjectBackupRestoreCoordinator,
  ) {}

  async execute(input: { projectId: number; archive: Buffer; actorUserId?: number | null }): Promise<ProjectBackupRestoreResult> {
    const { projectId, actorUserId = null } = input;
    const project = await requireBackupProject(this.catalog, this.transactions, projectId);
    const bundle = await this.archive.loadBundle(input.archive);
    const validation = await this.validation.validate(projectId, bundle);
    if (!validation.canRestore) throw new BadRequestException('Backup cannot be restored until validation issues are resolved');
    return this.coordinator.restore({ projectId, project, bundle, validation, actorUserId });
  }
}
