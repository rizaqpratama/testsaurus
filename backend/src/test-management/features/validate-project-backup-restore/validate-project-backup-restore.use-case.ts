import { Inject, Injectable } from '@nestjs/common';
import type { ProjectBackupValidationResult } from '@testsaurus/shared';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { ProjectBackupArchive } from '../../domain/backup/project-backup-archive';
import { requireBackupProject } from '../../domain/backup/project-backup-project';
import { ProjectBackupValidation } from '../../domain/backup/project-backup-validation';
import { CatalogBackupFacade } from '../../public/catalog-backup.facade';

@Injectable()
export class ValidateProjectBackupRestoreUseCase {
  constructor(
    private readonly catalog: CatalogBackupFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly transactions: DatabaseTransactionScopes,
    private readonly archive: ProjectBackupArchive,
    private readonly validation: ProjectBackupValidation,
  ) {}

  async execute(input: { projectId: number; archive: Buffer }): Promise<ProjectBackupValidationResult> {
    const { projectId } = input;
    await requireBackupProject(this.catalog, this.transactions, projectId);
    return this.validation.validate(projectId, await this.archive.loadBundle(input.archive));
  }
}
