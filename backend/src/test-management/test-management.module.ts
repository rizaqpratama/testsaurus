import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { IdentityAuditActivityFacade } from '../identity/public/identity-audit-activity.facade';
import { PlatformModule } from '../platform/platform.module';
import { StorageModule } from '../platform/public/storage.module';
import { AutomationHealthCheckScheduleBootstrapService } from './adapters/automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckExecutor } from './adapters/automation-health-check.executor';
import { AutomationHealthEvidenceAdapter } from './adapters/automation-health-evidence.adapter';
import { AutomationHealthSchedulePayloadPolicy } from './adapters/automation-health-schedule-payload.policy';
import { CoverageReportingScheduleBootstrapService } from './adapters/coverage-reporting-schedule-bootstrap.service';
import { CoverageReportingExecutor } from './adapters/coverage-reporting.executor';
import { ProjectBackupExecutor } from './adapters/project-backup.executor';
import { CucumberStudioClient } from './adapters/cucumber-studio.client';
import { GithubCatalogClient } from './adapters/github-catalog.client';
import { CatalogProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { AUTOMATION_HEALTH_EVIDENCE } from './domain/automation-health-evidence';
import { ProjectBackupArchive } from './domain/backup/project-backup-archive';
import { ProjectBackupCreation } from './domain/backup/project-backup-creation';
import { ProjectBackupRestoreCoordinator } from './domain/backup/project-backup-restore';
import { ProjectBackupValidation } from './domain/backup/project-backup-validation';
import { CucumberDestination } from './domain/cucumber-destination';
import { CucumberMigrationSkip } from './domain/cucumber-migration-skip.entity';
import { CucumberMigrationState } from './domain/cucumber-migration-state';
import { CucumberScenarioText } from './domain/cucumber-scenario-text';
import { CucumberScenariosQuery } from './domain/cucumber-scenarios-query';
import { CUCUMBER_SOURCE } from './domain/cucumber-source';
import { CucumberSourceCatalog } from './domain/cucumber-source-catalog';
import { Folder } from './domain/folder.entity';
import { ProjectBackup } from './domain/project-backup.entity';
import { GITHUB_CATALOG_SOURCE } from './domain/github-catalog-source';
import { GithubDiscoveryAccessResolver } from './domain/github-discovery-access';
import { ProjectCoverageCapture } from './domain/project-coverage-capture';
import { ProjectTestCoverageSnapshot } from './domain/project-test-coverage-snapshot.entity';
import { Project } from './domain/project.entity';
import { Tag } from './domain/tag.entity';
import { TestCaseCreation } from './domain/test-case-creation';
import { TestCaseMetadata } from './domain/test-case-metadata.entity';
import { TestCaseSearch } from './domain/test-case-search';
import { TestCase } from './domain/test-case.entity';
import { TestSuiteWorkflow } from './domain/test-suite-workflow.entity';
import { TestSuite } from './domain/test-suite.entity';
import { AddTestCaseTagController } from './features/add-test-case-tag/add-test-case-tag.controller';
import { AddTestCaseTagUseCase } from './features/add-test-case-tag/add-test-case-tag.use-case';
import { ApplyBackupProjectSettingsUseCase } from './features/apply-backup-project-settings/apply-backup-project-settings.use-case';
import { ApplyBulkTestCaseTagsController } from './features/apply-bulk-test-case-tags/apply-bulk-test-case-tags.controller';
import { ApplyBulkTestCaseTagsUseCase } from './features/apply-bulk-test-case-tags/apply-bulk-test-case-tags.use-case';
import { CaptureAllProjectCoverageUseCase } from './features/capture-all-project-coverage/capture-all-project-coverage.use-case';
import { CaptureProjectCoverageUseCase } from './features/capture-project-coverage/capture-project-coverage.use-case';
import { ClearBackupCatalogUseCase } from './features/clear-backup-catalog/clear-backup-catalog.use-case';
import { CountFilteredCatalogCasesUseCase } from './features/count-filtered-catalog-cases/count-filtered-catalog-cases.use-case';
import { CountFolderTestCasesController } from './features/count-folder-test-cases/count-folder-test-cases.controller';
import { CountFolderTestCasesUseCase } from './features/count-folder-test-cases/count-folder-test-cases.use-case';
import { CreateCucumberMigrationSkipController } from './features/create-cucumber-migration-skip/create-cucumber-migration-skip.controller';
import { CreateCucumberMigrationSkipUseCase } from './features/create-cucumber-migration-skip/create-cucumber-migration-skip.use-case';
import { CreateEmbeddedScenarioController } from './features/create-embedded-scenario/create-embedded-scenario.controller';
import { CreateEmbeddedScenarioUseCase } from './features/create-embedded-scenario/create-embedded-scenario.use-case';
import { CreateFolderController } from './features/create-folder/create-folder.controller';
import { CreateFolderUseCase } from './features/create-folder/create-folder.use-case';
import { CreateProjectBackupController } from './features/create-project-backup/create-project-backup.controller';
import { CreateProjectBackupUseCase } from './features/create-project-backup/create-project-backup.use-case';
import { CreateProjectController } from './features/create-project/create-project.controller';
import { CreateProjectUseCase } from './features/create-project/create-project.use-case';
import { CreateRootTestCaseUseCase } from './features/create-root-test-case/create-root-test-case.use-case';
import { CreateSuiteWorkflowController } from './features/create-suite-workflow/create-suite-workflow.controller';
import { CreateSuiteWorkflowUseCase } from './features/create-suite-workflow/create-suite-workflow.use-case';
import { CreateTagController } from './features/create-tag/create-tag.controller';
import { CreateTagUseCase } from './features/create-tag/create-tag.use-case';
import { CreateTestCaseController } from './features/create-test-case/create-test-case.controller';
import { CreateTestCaseUseCase } from './features/create-test-case/create-test-case.use-case';
import { CreateTestSuiteController } from './features/create-test-suite/create-test-suite.controller';
import { CreateTestSuiteUseCase } from './features/create-test-suite/create-test-suite.use-case';
import { DeleteFolderController } from './features/delete-folder/delete-folder.controller';
import { DeleteFolderUseCase } from './features/delete-folder/delete-folder.use-case';
import { DeleteProjectBackupController } from './features/delete-project-backup/delete-project-backup.controller';
import { DeleteProjectBackupUseCase } from './features/delete-project-backup/delete-project-backup.use-case';
import { DeleteProjectController } from './features/delete-project/delete-project.controller';
import { DeleteProjectUseCase } from './features/delete-project/delete-project.use-case';
import { DeleteSuiteWorkflowController } from './features/delete-suite-workflow/delete-suite-workflow.controller';
import { DeleteSuiteWorkflowUseCase } from './features/delete-suite-workflow/delete-suite-workflow.use-case';
import { DeleteTagController } from './features/delete-tag/delete-tag.controller';
import { DeleteTagUseCase } from './features/delete-tag/delete-tag.use-case';
import { DeleteTestCaseMetadataKeyController } from './features/delete-test-case-metadata-key/delete-test-case-metadata-key.controller';
import { DeleteTestCaseMetadataKeyUseCase } from './features/delete-test-case-metadata-key/delete-test-case-metadata-key.use-case';
import { DeleteTestCaseController } from './features/delete-test-case/delete-test-case.controller';
import { DeleteTestCaseUseCase } from './features/delete-test-case/delete-test-case.use-case';
import { DeleteTestSuiteController } from './features/delete-test-suite/delete-test-suite.controller';
import { DeleteTestSuiteUseCase } from './features/delete-test-suite/delete-test-suite.use-case';
import { DownloadProjectBackupController } from './features/download-project-backup/download-project-backup.controller';
import { DownloadProjectBackupUseCase } from './features/download-project-backup/download-project-backup.use-case';
import { DuplicateTestCaseController } from './features/duplicate-test-case/duplicate-test-case.controller';
import { DuplicateTestCaseUseCase } from './features/duplicate-test-case/duplicate-test-case.use-case';
import { ExportBackupCatalogUseCase } from './features/export-backup-catalog/export-backup-catalog.use-case';
import { FindCatalogDuplicatesUseCase } from './features/find-catalog-duplicates/find-catalog-duplicates.use-case';
import { FindRunnableCatalogCaseUseCase } from './features/find-runnable-catalog-case/find-runnable-catalog-case.use-case';
import { FindTestCaseTitleConflictsController } from './features/find-test-case-title-conflicts/find-test-case-title-conflicts.controller';
import { FindTestCaseTitleConflictsUseCase } from './features/find-test-case-title-conflicts/find-test-case-title-conflicts.use-case';
import { GetBackupProjectUseCase } from './features/get-backup-project/get-backup-project.use-case';
import { GetCatalogCoverageAnalysisUseCase } from './features/get-catalog-coverage-analysis/get-catalog-coverage-analysis.use-case';
import { GetCatalogEmbeddingInputUseCase } from './features/get-catalog-embedding-input/get-catalog-embedding-input.use-case';
import { GetCatalogHealthSourcesUseCase } from './features/get-catalog-health-sources/get-catalog-health-sources.use-case';
import { GetCatalogReviewCandidatesUseCase } from './features/get-catalog-review-candidates/get-catalog-review-candidates.use-case';
import { GetCatalogWorkflowsUseCase } from './features/get-catalog-workflows/get-catalog-workflows.use-case';
import { GetExecutionCaseContentsUseCase } from './features/get-execution-case-contents/get-execution-case-contents.use-case';
import { GetExecutionDefinitionsUseCase } from './features/get-execution-definitions/get-execution-definitions.use-case';
import { GetFolderController } from './features/get-folder/get-folder.controller';
import { GetFolderUseCase } from './features/get-folder/get-folder.use-case';
import { GetLiveCatalogCasesUseCase } from './features/get-live-catalog-cases/get-live-catalog-cases.use-case';
import { GetProjectCoverageHistoryUseCase } from './features/get-project-coverage-history/get-project-coverage-history.use-case';
import { GetProjectDispatchConfigurationUseCase } from './features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import { GetProjectLabelUseCase } from './features/get-project-label/get-project-label.use-case';
import { GetProjectOverviewController } from './features/get-project-overview/get-project-overview.controller';
import { GetProjectOverviewUseCase } from './features/get-project-overview/get-project-overview.use-case';
import { GetProjectController } from './features/get-project/get-project.controller';
import { GetProjectUseCase } from './features/get-project/get-project.use-case';
import { GetSemanticCatalogCandidatesUseCase } from './features/get-semantic-catalog-candidates/get-semantic-catalog-candidates.use-case';
import { GetSuiteDispatchWorkflowsUseCase } from './features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import { GetTestCaseController } from './features/get-test-case/get-test-case.controller';
import { GetTestCaseUseCase } from './features/get-test-case/get-test-case.use-case';
import { GetTestSuiteController } from './features/get-test-suite/get-test-suite.controller';
import { GetTestSuiteUseCase } from './features/get-test-suite/get-test-suite.use-case';
import { ImportCucumberScenariosController } from './features/import-cucumber-scenarios/import-cucumber-scenarios.controller';
import { ImportCucumberScenariosUseCase } from './features/import-cucumber-scenarios/import-cucumber-scenarios.use-case';
import { InitializeCatalogSearchIndexUseCase } from './features/initialize-catalog-search-index/initialize-catalog-search-index.use-case';
import { ListCatalogIndexTargetsUseCase } from './features/list-catalog-index-targets/list-catalog-index-targets.use-case';
import { ListCucumberFoldersController } from './features/list-cucumber-folders/list-cucumber-folders.controller';
import { ListCucumberFoldersUseCase } from './features/list-cucumber-folders/list-cucumber-folders.use-case';
import { ListCucumberScenariosController } from './features/list-cucumber-scenarios/list-cucumber-scenarios.controller';
import { ListCucumberScenariosUseCase } from './features/list-cucumber-scenarios/list-cucumber-scenarios.use-case';
import { ListEmbeddedDefinitionsUseCase } from './features/list-embedded-definitions/list-embedded-definitions.use-case';
import { ListExecutionPlanTagsUseCase } from './features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import { ListFoldersController } from './features/list-folders/list-folders.controller';
import { ListFoldersUseCase } from './features/list-folders/list-folders.use-case';
import { ListGithubBranchesController } from './features/list-github-branches/list-github-branches.controller';
import { ListGithubBranchesUseCase } from './features/list-github-branches/list-github-branches.use-case';
import { ListGithubRepositoriesController } from './features/list-github-repositories/list-github-repositories.controller';
import { ListGithubRepositoriesUseCase } from './features/list-github-repositories/list-github-repositories.use-case';
import { ListGithubTestDataProfilesController } from './features/list-github-test-data-profiles/list-github-test-data-profiles.controller';
import { ListGithubTestDataProfilesUseCase } from './features/list-github-test-data-profiles/list-github-test-data-profiles.use-case';
import { ListGithubWorkflowsController } from './features/list-github-workflows/list-github-workflows.controller';
import { ListGithubWorkflowsUseCase } from './features/list-github-workflows/list-github-workflows.use-case';
import { ListProjectBackupsController } from './features/list-project-backups/list-project-backups.controller';
import { ListProjectBackupsUseCase } from './features/list-project-backups/list-project-backups.use-case';
import { ListProjectCatalogCaseIdsUseCase } from './features/list-project-catalog-case-ids/list-project-catalog-case-ids.use-case';
import { ListProjectMetadataKeysController } from './features/list-project-metadata-keys/list-project-metadata-keys.controller';
import { ListProjectMetadataKeysUseCase } from './features/list-project-metadata-keys/list-project-metadata-keys.use-case';
import { ListProjectStepsController } from './features/list-project-steps/list-project-steps.controller';
import { ListProjectStepsUseCase } from './features/list-project-steps/list-project-steps.use-case';
import { ListProjectsController } from './features/list-projects/list-projects.controller';
import { ListProjectsUseCase } from './features/list-projects/list-projects.use-case';
import { ListSuiteWorkflowsController } from './features/list-suite-workflows/list-suite-workflows.controller';
import { ListSuiteWorkflowsUseCase } from './features/list-suite-workflows/list-suite-workflows.use-case';
import { ListTagsController } from './features/list-tags/list-tags.controller';
import { ListTagsUseCase } from './features/list-tags/list-tags.use-case';
import { ListTestSuitesController } from './features/list-test-suites/list-test-suites.controller';
import { ListTestSuitesUseCase } from './features/list-test-suites/list-test-suites.use-case';
import { LockCatalogProjectUseCase } from './features/lock-catalog-project/lock-catalog-project.use-case';
import { LockCatalogReviewCaseUseCase } from './features/lock-catalog-review-case/lock-catalog-review-case.use-case';
import { PrepareBackupCatalogRestoreUseCase } from './features/prepare-backup-catalog-restore/prepare-backup-catalog-restore.use-case';
import { PromoteReviewedCatalogCaseUseCase } from './features/promote-reviewed-catalog-case/promote-reviewed-catalog-case.use-case';
import { RemoveCucumberMigrationSkipController } from './features/remove-cucumber-migration-skip/remove-cucumber-migration-skip.controller';
import { RemoveCucumberMigrationSkipUseCase } from './features/remove-cucumber-migration-skip/remove-cucumber-migration-skip.use-case';
import { RemoveTestCaseTagController } from './features/remove-test-case-tag/remove-test-case-tag.controller';
import { RemoveTestCaseTagUseCase } from './features/remove-test-case-tag/remove-test-case-tag.use-case';
import { ReorderFolderTestCasesController } from './features/reorder-folder-test-cases/reorder-folder-test-cases.controller';
import { ReorderFolderTestCasesUseCase } from './features/reorder-folder-test-cases/reorder-folder-test-cases.use-case';
import { ResolveBackupWorkflowUseCase } from './features/resolve-backup-workflow/resolve-backup-workflow.use-case';
import { ResolveFolderUseCase } from './features/resolve-folder/resolve-folder.use-case';
import { ResolveSuiteWorkflowUseCase } from './features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import { ResolveTestSuiteUseCase } from './features/resolve-test-suite/resolve-test-suite.use-case';
import { RestoreBackupCasesUseCase } from './features/restore-backup-cases/restore-backup-cases.use-case';
import { RestoreProjectBackupController } from './features/restore-project-backup/restore-project-backup.controller';
import { RestoreProjectBackupUseCase } from './features/restore-project-backup/restore-project-backup.use-case';
import { RunAutomationHealthCheckUseCase } from './features/run-automation-health-check/run-automation-health-check.use-case';
import { ScanTestCaseGherkinIssuesController } from './features/scan-test-case-gherkin-issues/scan-test-case-gherkin-issues.controller';
import { ScanTestCaseGherkinIssuesUseCase } from './features/scan-test-case-gherkin-issues/scan-test-case-gherkin-issues.use-case';
import { SearchTestCasesController } from './features/search-test-cases/search-test-cases.controller';
import { SearchTestCasesUseCase } from './features/search-test-cases/search-test-cases.use-case';
import { SyncCucumberFoldersController } from './features/sync-cucumber-folders/sync-cucumber-folders.controller';
import { SyncCucumberFoldersUseCase } from './features/sync-cucumber-folders/sync-cucumber-folders.use-case';
import { SyncTestCaseReferencesController } from './features/sync-test-case-references/sync-test-case-references.controller';
import { SyncTestCaseReferencesUseCase } from './features/sync-test-case-references/sync-test-case-references.use-case';
import { ValidateProjectBackupRestoreController } from './features/validate-project-backup-restore/validate-project-backup-restore.controller';
import { ValidateProjectBackupRestoreUseCase } from './features/validate-project-backup-restore/validate-project-backup-restore.use-case';
import { UpdateCatalogSearchDocumentUseCase } from './features/update-catalog-search-document/update-catalog-search-document.use-case';
import { UpdateFolderController } from './features/update-folder/update-folder.controller';
import { UpdateFolderUseCase } from './features/update-folder/update-folder.use-case';
import { UpdateProjectController } from './features/update-project/update-project.controller';
import { UpdateProjectUseCase } from './features/update-project/update-project.use-case';
import { UpdateSuiteWorkflowController } from './features/update-suite-workflow/update-suite-workflow.controller';
import { UpdateSuiteWorkflowUseCase } from './features/update-suite-workflow/update-suite-workflow.use-case';
import { UpdateTagController } from './features/update-tag/update-tag.controller';
import { UpdateTagUseCase } from './features/update-tag/update-tag.use-case';
import { UpdateTestCaseController } from './features/update-test-case/update-test-case.controller';
import { UpdateTestCaseUseCase } from './features/update-test-case/update-test-case.use-case';
import { UpdateTestSuiteController } from './features/update-test-suite/update-test-suite.controller';
import { UpdateTestSuiteUseCase } from './features/update-test-suite/update-test-suite.use-case';
import { UpsertTestCaseMetadataController } from './features/upsert-test-case-metadata/upsert-test-case-metadata.controller';
import { UpsertTestCaseMetadataUseCase } from './features/upsert-test-case-metadata/upsert-test-case-metadata.use-case';
import { AutomationHealthEvidenceRegistry } from './public/automation-health-evidence.registry';
import { CatalogBackupFacade } from './public/catalog-backup.facade';
import { CatalogCasesFacade } from './public/catalog-cases.facade';
import { CatalogDiscoveryFacade } from './public/catalog-discovery.facade';
import { CatalogEnrichmentRegistry } from './public/catalog-enrichment.registry';
import { CatalogMaintenanceFacade } from './public/catalog-maintenance.facade';
import { CatalogReviewFacade } from './public/catalog-review.facade';
import { CatalogSearchFacade } from './public/catalog-search.facade';
import { CoverageFacade } from './public/coverage.facade';
import { ExecutionCatalogFacade } from './public/execution-catalog.facade';
import { FolderCatalogFacade } from './public/folder-catalog.facade';
import { ProjectExecutionOverviewRegistry } from './public/project-execution-overview.registry';
import { ProjectBackupParticipants } from './public/project-backup-participants';
import { TestCaseTrashPurgeExecutor } from './adapters/test-case-trash-purge.executor';
import { TestCaseTrashPurgeScheduleBootstrapService } from './adapters/test-case-trash-purge-schedule-bootstrap.service';
import { TestCasePurge } from './domain/trash/test-case-purge';
import { TestCaseTrashImpact } from './domain/trash/test-case-trash-impact';
import { TestCaseTrasher } from './domain/trash/test-case-trasher';
import { TrashSelection } from './domain/trash/trash-selection';
import { GetEmbeddedScenarioStepSourceController } from './features/get-embedded-scenario-step-source/get-embedded-scenario-step-source.controller';
import { GetEmbeddedScenarioStepSourceUseCase } from './features/get-embedded-scenario-step-source/get-embedded-scenario-step-source.use-case';
import { GetExecutionCaseStatesUseCase } from './features/get-execution-case-states/get-execution-case-states.use-case';
import { GetFolderDeleteImpactController } from './features/get-folder-delete-impact/get-folder-delete-impact.controller';
import { GetFolderDeleteImpactUseCase } from './features/get-folder-delete-impact/get-folder-delete-impact.use-case';
import { GetTestCaseDeleteImpactController } from './features/get-test-case-delete-impact/get-test-case-delete-impact.controller';
import { GetTestCaseDeleteImpactUseCase } from './features/get-test-case-delete-impact/get-test-case-delete-impact.use-case';
import { ListTrashedTestCasesController } from './features/list-trashed-test-cases/list-trashed-test-cases.controller';
import { ListTrashedTestCasesUseCase } from './features/list-trashed-test-cases/list-trashed-test-cases.use-case';
import { PurgeTrashedTestCasesController } from './features/purge-trashed-test-cases/purge-trashed-test-cases.controller';
import { PurgeTrashedTestCasesUseCase } from './features/purge-trashed-test-cases/purge-trashed-test-cases.use-case';
import { RestoreTrashedTestCasesController } from './features/restore-trashed-test-cases/restore-trashed-test-cases.controller';
import { RestoreTrashedTestCasesUseCase } from './features/restore-trashed-test-cases/restore-trashed-test-cases.use-case';
import { TrashTestCasesController } from './features/trash-test-cases/trash-test-cases.controller';
import { TrashTestCasesUseCase } from './features/trash-test-cases/trash-test-cases.use-case';
import { TestCaseTrashParticipants } from './public/test-case-trash-participants';

const AUTOMATION_HEALTH_AUDIT_REGISTRATION = Symbol('AutomationHealthAuditRegistration');

@Module({
  imports: [
    PlatformModule,
    IdentityModule,
    StorageModule,
    TypeOrmModule.forFeature([Project, Tag, TestSuite, TestSuiteWorkflow, Folder, TestCase, TestCaseMetadata, ProjectTestCoverageSnapshot, CucumberMigrationSkip, ProjectBackup]),
  ],
  providers: [AutomationHealthEvidenceRegistry, ProjectBackupParticipants, TestCaseTrashParticipants,
    TrashSelection, TestCaseTrashImpact, TestCaseTrasher, TestCasePurge,
    TestCaseTrashPurgeExecutor, TestCaseTrashPurgeScheduleBootstrapService,
    GetTestCaseDeleteImpactUseCase, TrashTestCasesUseCase, ListTrashedTestCasesUseCase, RestoreTrashedTestCasesUseCase, PurgeTrashedTestCasesUseCase,
    GetFolderDeleteImpactUseCase, GetEmbeddedScenarioStepSourceUseCase, GetExecutionCaseStatesUseCase,
    CatalogReviewFacade, LockCatalogProjectUseCase, CountFilteredCatalogCasesUseCase, GetCatalogHealthSourcesUseCase, ListProjectCatalogCaseIdsUseCase, GetCatalogReviewCandidatesUseCase, LockCatalogReviewCaseUseCase, PromoteReviewedCatalogCaseUseCase,
    CatalogBackupFacade, GetBackupProjectUseCase, ExportBackupCatalogUseCase, ApplyBackupProjectSettingsUseCase, ClearBackupCatalogUseCase, PrepareBackupCatalogRestoreUseCase, RestoreBackupCasesUseCase, ResolveBackupWorkflowUseCase,
    GetCatalogCoverageAnalysisUseCase,
    CatalogSearchFacade, InitializeCatalogSearchIndexUseCase, ListCatalogIndexTargetsUseCase, GetCatalogEmbeddingInputUseCase, UpdateCatalogSearchDocumentUseCase, FindCatalogDuplicatesUseCase, GetSemanticCatalogCandidatesUseCase,
    GetCatalogWorkflowsUseCase,
    GetLiveCatalogCasesUseCase,
    FindRunnableCatalogCaseUseCase,
    CatalogDiscoveryFacade,
    GithubDiscoveryAccessResolver,
    { provide: GITHUB_CATALOG_SOURCE, useClass: GithubCatalogClient },
    ListGithubRepositoriesUseCase,
    ListGithubWorkflowsUseCase,
    ListGithubBranchesUseCase,
    ListGithubTestDataProfilesUseCase,
    { provide: CUCUMBER_SOURCE, useClass: CucumberStudioClient },
    CucumberSourceCatalog,
    CucumberScenarioText,
    CucumberMigrationState,
    CucumberDestination,
    CucumberScenariosQuery,
    ListCucumberFoldersUseCase,
    ListCucumberScenariosUseCase,
    ImportCucumberScenariosUseCase,
    SyncCucumberFoldersUseCase,
    CreateCucumberMigrationSkipUseCase,
    RemoveCucumberMigrationSkipUseCase,
    { provide: AUTOMATION_HEALTH_EVIDENCE, useClass: AutomationHealthEvidenceAdapter },
    {
      // Identity's audit reader is the one health evidence Management registers itself; Execution registers its own.
      provide: AUTOMATION_HEALTH_AUDIT_REGISTRATION,
      inject: [AutomationHealthEvidenceRegistry, IdentityAuditActivityFacade],
      useFactory: (registry: AutomationHealthEvidenceRegistry, audit: IdentityAuditActivityFacade) => {
        registry.registerAudit(audit); return true;
      },
    },
    RunAutomationHealthCheckUseCase,
    AutomationHealthCheckExecutor, AutomationHealthSchedulePayloadPolicy, AutomationHealthCheckScheduleBootstrapService,
    CatalogMaintenanceFacade,
    ProjectCoverageCapture,
    CaptureProjectCoverageUseCase,
    CaptureAllProjectCoverageUseCase,
    CoverageReportingExecutor, CoverageReportingScheduleBootstrapService,
    GetProjectCoverageHistoryUseCase,
    CoverageFacade,
    CatalogCasesFacade,
    TestCaseSearch,
    SearchTestCasesUseCase,
    ScanTestCaseGherkinIssuesUseCase,
    TestCaseCreation,
    GetTestCaseUseCase,
    CreateTestCaseUseCase,
    CreateEmbeddedScenarioUseCase,
    CreateRootTestCaseUseCase,
    DuplicateTestCaseUseCase,
    UpdateTestCaseUseCase,
    DeleteTestCaseUseCase,
    CatalogEnrichmentRegistry,
    UpsertTestCaseMetadataUseCase,
    DeleteTestCaseMetadataKeyUseCase,
    AddTestCaseTagUseCase,
    RemoveTestCaseTagUseCase,
    ReorderFolderTestCasesUseCase,
    SyncTestCaseReferencesUseCase,
    ApplyBulkTestCaseTagsUseCase,
    FindTestCaseTitleConflictsUseCase,
    ListProjectMetadataKeysUseCase,
    ListProjectStepsUseCase,
    GetProjectLabelUseCase,
    ListProjectsUseCase,
    GetProjectUseCase,
    CreateProjectUseCase,
    UpdateProjectUseCase,
    DeleteProjectUseCase,
    GetProjectOverviewUseCase,
    ProjectExecutionOverviewRegistry,
    FolderCatalogFacade,
    ListFoldersUseCase,
    CountFolderTestCasesUseCase,
    ResolveFolderUseCase,
    GetFolderUseCase,
    CreateFolderUseCase,
    UpdateFolderUseCase,
    DeleteFolderUseCase,
    ExecutionCatalogFacade,
    GetExecutionDefinitionsUseCase,
    GetExecutionCaseContentsUseCase,
    ListEmbeddedDefinitionsUseCase,
    ResolveTestSuiteUseCase,
    ResolveSuiteWorkflowUseCase,
    GetSuiteDispatchWorkflowsUseCase,
    GetProjectDispatchConfigurationUseCase,
    ListExecutionPlanTagsUseCase,
    ListTestSuitesUseCase,
    GetTestSuiteUseCase,
    CreateTestSuiteUseCase,
    UpdateTestSuiteUseCase,
    DeleteTestSuiteUseCase,
    ListSuiteWorkflowsUseCase,
    CreateSuiteWorkflowUseCase,
    UpdateSuiteWorkflowUseCase,
    DeleteSuiteWorkflowUseCase,
    CatalogProjectOwnershipAdapter,
    ProjectBackupArchive, ProjectBackupValidation, ProjectBackupCreation, ProjectBackupRestoreCoordinator, ProjectBackupExecutor,
    ListProjectBackupsUseCase, CreateProjectBackupUseCase, DeleteProjectBackupUseCase, DownloadProjectBackupUseCase,
    ValidateProjectBackupRestoreUseCase, RestoreProjectBackupUseCase,
    ListTagsUseCase,
    CreateTagUseCase,
    UpdateTagUseCase,
    DeleteTagUseCase,
  ],
  exports: [AutomationHealthEvidenceRegistry, ProjectBackupParticipants, TestCaseTrashParticipants, CatalogReviewFacade,
    CatalogBackupFacade,
    CatalogSearchFacade,
    CatalogDiscoveryFacade,
    CoverageFacade,
    CatalogCasesFacade,
    CatalogEnrichmentRegistry,
    ProjectExecutionOverviewRegistry,
    ExecutionCatalogFacade,
    FolderCatalogFacade,
  ],
  controllers: [
    ListGithubRepositoriesController,
    ListGithubWorkflowsController,
    ListGithubBranchesController,
    ListGithubTestDataProfilesController,
    ListCucumberFoldersController,
    ListCucumberScenariosController,
    ImportCucumberScenariosController,
    SyncCucumberFoldersController,
    CreateCucumberMigrationSkipController,
    RemoveCucumberMigrationSkipController,
    SearchTestCasesController,
    ScanTestCaseGherkinIssuesController,
    GetTestCaseController,
    CreateTestCaseController,
    CreateEmbeddedScenarioController,
    DuplicateTestCaseController,
    UpdateTestCaseController,
    DeleteTestCaseController,
    UpsertTestCaseMetadataController,
    DeleteTestCaseMetadataKeyController,
    AddTestCaseTagController,
    RemoveTestCaseTagController,
    ReorderFolderTestCasesController,
    SyncTestCaseReferencesController,
    ApplyBulkTestCaseTagsController,
    FindTestCaseTitleConflictsController,
    ListProjectMetadataKeysController,
    ListProjectStepsController,
    ListProjectsController,
    GetProjectController,
    CreateProjectController,
    UpdateProjectController,
    DeleteProjectController,
    GetProjectOverviewController,
    ListFoldersController,
    CountFolderTestCasesController,
    GetFolderController,
    CreateFolderController,
    UpdateFolderController,
    DeleteFolderController,
    ListTestSuitesController,
    GetTestSuiteController,
    CreateTestSuiteController,
    UpdateTestSuiteController,
    DeleteTestSuiteController,
    ListSuiteWorkflowsController,
    CreateSuiteWorkflowController,
    UpdateSuiteWorkflowController,
    DeleteSuiteWorkflowController,
    ListTagsController,
    CreateTagController,
    UpdateTagController,
    DeleteTagController,
    ListProjectBackupsController,
    CreateProjectBackupController,
    DeleteProjectBackupController,
    DownloadProjectBackupController,
    ValidateProjectBackupRestoreController,
    RestoreProjectBackupController,
    GetTestCaseDeleteImpactController,
    TrashTestCasesController,
    ListTrashedTestCasesController,
    RestoreTrashedTestCasesController,
    PurgeTrashedTestCasesController,
    GetFolderDeleteImpactController,
    GetEmbeddedScenarioStepSourceController,
  ],
})
export class TestManagementModule {}
