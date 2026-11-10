import { Injectable } from '@nestjs/common';
import { DatabaseTransactionScope } from '../../platform/public/database-transaction-scopes';
import { ApplyBackupProjectSettingsUseCase } from '../features/apply-backup-project-settings/apply-backup-project-settings.use-case';
import { ClearBackupCatalogUseCase } from '../features/clear-backup-catalog/clear-backup-catalog.use-case';
import { ExportBackupCatalogUseCase } from '../features/export-backup-catalog/export-backup-catalog.use-case';
import { GetBackupProjectUseCase } from '../features/get-backup-project/get-backup-project.use-case';
import { PrepareBackupCatalogRestoreUseCase } from '../features/prepare-backup-catalog-restore/prepare-backup-catalog-restore.use-case';
import { ResolveBackupWorkflowUseCase } from '../features/resolve-backup-workflow/resolve-backup-workflow.use-case';
import { RestoreBackupCasesUseCase } from '../features/restore-backup-cases/restore-backup-cases.use-case';
import { CatalogBackupCase, CatalogBackupData, CatalogBackupFolder, CatalogBackupProject, CatalogBackupTag, CatalogProjectRestoreSettings, CatalogRestoreIds, CatalogRestorePreparation } from './catalog-backup.types';
import { CatalogWorkflow } from './execution-catalog.types';

@Injectable()
export class CatalogBackupFacade {
  constructor(private readonly projects: GetBackupProjectUseCase, private readonly exports: ExportBackupCatalogUseCase,
    private readonly settings: ApplyBackupProjectSettingsUseCase, private readonly clearing: ClearBackupCatalogUseCase,
    private readonly preparation: PrepareBackupCatalogRestoreUseCase, private readonly cases: RestoreBackupCasesUseCase,
    private readonly workflows: ResolveBackupWorkflowUseCase) { }
  project(projectId: number, scope?: DatabaseTransactionScope): Promise<CatalogBackupProject | null> {
    return this.projects.execute({ projectId, scope });
  }
  exportCatalog(projectId: number, scope?: DatabaseTransactionScope): Promise<CatalogBackupData> {
    return this.exports.execute({ projectId, scope });
  }
  applyProjectSettings(projectId: number, settings: CatalogProjectRestoreSettings, scope: DatabaseTransactionScope): Promise<void> {
    return this.settings.execute({ projectId, settings, scope });
  }
  clearCatalog(projectId: number, scope: DatabaseTransactionScope): Promise<void> { return this.clearing.execute({ projectId, scope }); }
  prepareRestore(projectId: number, folders: CatalogBackupFolder[], tags: CatalogBackupTag[], scope: DatabaseTransactionScope): Promise<CatalogRestorePreparation> {
    return this.preparation.execute({ projectId, folders, tags, scope });
  }
  restoreCases(projectId: number, testCases: CatalogBackupCase[], folderIds: CatalogRestoreIds, tagIds: CatalogRestoreIds, scope: DatabaseTransactionScope): Promise<CatalogRestoreIds> {
    return this.cases.execute({ projectId, testCases, folderIds, tagIds, scope });
  }
  workflowForRestore(suiteId: number, workflowFile: string | undefined, workflowName: string | undefined, scope: DatabaseTransactionScope): Promise<CatalogWorkflow | null> {
    return this.workflows.execute({ suiteId, workflowFile, workflowName, scope });
  }
}
