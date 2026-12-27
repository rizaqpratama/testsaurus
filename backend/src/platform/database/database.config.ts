import { RepairCucumberMigrationSkips1793600000000 } from './migrations/1793600000000-RepairCucumberMigrationSkips';
import { RemoveCucumberStudio1793700000000 } from './migrations/1793700000000-RemoveCucumberStudio';
import { IndexTrashRemovalsByRun1793600000001 } from './migrations/1793600000001-IndexTrashRemovalsByRun';
import { AddTestCaseTrash1793600000000 } from './migrations/1793600000000-AddTestCaseTrash';
import type { DataSourceOptions } from 'typeorm';
import { Dashboard, DashboardPreference } from '../../test-execution/domain/dashboards/dashboard.entity';
import { ProjectTestCoverageSnapshot } from '../../test-management/domain/project-test-coverage-snapshot.entity';
import { CreateDashboards1761400000000 } from './migrations/1761400000000-CreateDashboards';
import { CreateTestCoverageSnapshots1761500000000 } from './migrations/1761500000000-CreateTestCoverageSnapshots';
import { IndexTestCaseHealthEvidence1761600000000 } from './migrations/1761600000000-IndexTestCaseHealthEvidence';
import { PersistExecutionLayoutJobIds1791700000000 } from './migrations/1791700000000-PersistExecutionLayoutJobIds';
import { AddDriftedRefsToTestRunIngests1791700000001 } from './migrations/1791700000001-AddDriftedRefsToTestRunIngests';
import { AddIngestDiagnostics1791700000002 } from './migrations/1791700000002-AddIngestDiagnostics';
import { AddBuildAttempts1791800000000 } from './migrations/1791800000000-AddBuildAttempts';
import { TrackAttemptReportFailures1793000000000 } from './migrations/1793000000000-TrackAttemptReportFailures';
import { NativeGithubIngestProvenance1793100000000 } from './migrations/1793100000000-NativeGithubIngestProvenance';
import { VersionCoverageSnapshots1793200000000 } from './migrations/1793200000000-VersionCoverageSnapshots';
import { AddGithubDispatchAttempt1793300000000 } from './migrations/1793300000000-AddGithubDispatchAttempt';
import { AddErrorRateBuildExclusions1793500000000 } from './migrations/1793500000000-AddErrorRateBuildExclusions';

// entities
import { AiChatContextFile } from '../../intelligence/domain/ai-chat-context-file.entity';
import { AiChatFeedback } from '../../intelligence/domain/ai-chat-feedback.entity';
import { AiChatMessage } from '../../intelligence/domain/ai-chat-message.entity';
import { AiChatSession } from '../../intelligence/domain/ai-chat-session.entity';
import { TestRunArchivalPolicyEntity } from '../../test-execution/domain/test-run-archival-policy.entity';
import { AuditLog } from '../../identity/domain/audit-log.entity';
import { ProjectAutomationFailureRateSnapshot } from '../../test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from '../../test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from '../../test-execution/domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../../test-execution/domain/project-dashboard-automation-test-run.entity';
import { GenerationProfile } from '../../intelligence/domain/generation-profile.entity';
import { ApiKey } from '../../identity/domain/api-key.entity';
import { ProjectMember } from '../../identity/domain/project-member.entity';
import { Role } from '../../identity/domain/role.entity';
import { User } from '../../identity/domain/user.entity';
import { LlmModelCard } from '../../intelligence/domain/llm-model-card.entity';
import { LlmPlatformSettings } from '../../intelligence/domain/llm-platform-settings.entity';
import { KnowledgeDocument } from '../../intelligence/domain/knowledge-document.entity';
import { ProjectBackup } from '../../test-management/domain/project-backup.entity';
import { PromptBlock } from '../../intelligence/domain/prompt-block.entity';
import { PromptVersion } from '../../intelligence/domain/prompt-version.entity';
import { ScheduleExecution } from '../scheduling/entities/schedule-execution.entity';
import { Schedule } from '../scheduling/entities/schedule.entity';
import { Folder } from '../../test-management/domain/folder.entity';
import { Project } from '../../test-management/domain/project.entity';
import { Tag } from '../../test-management/domain/tag.entity';
import { TestCaseMetadata } from '../../test-management/domain/test-case-metadata.entity';
import { TestCase } from '../../test-management/domain/test-case.entity';
import { TestSuiteWorkflow } from '../../test-management/domain/test-suite-workflow.entity';
import { TestSuite } from '../../test-management/domain/test-suite.entity';
import { ProjectGoogleChatNotificationSettings } from '../../test-execution/domain/project-google-chat-notification-settings.entity';
import { TestRunArtifact } from '../../test-execution/domain/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../../test-execution/domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../../test-execution/domain/test-run-configured-test-case.entity';
import { TestCaseTrashRemoval } from '../../test-execution/domain/test-case-trash-removal.entity';
import { TestRunExecution } from '../../test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../../test-execution/domain/test-run-ingest.entity';
import { TestRunItem } from '../../test-execution/domain/test-run-item.entity';
import { TestRunNotificationConfig } from '../../test-execution/domain/test-run-notification-config.entity';
import { TestRunSnapshot } from '../../test-execution/domain/test-run-snapshot.entity';
import { TestRun } from '../../test-execution/domain/test-run.entity';
import { AddProjectAutomationFailureRateReporting1761100000000 } from './migrations/1761100000000-AddProjectAutomationFailureRateReporting';
import { FlattenScenarioOutlineItems1761200000000 } from './migrations/1761200000000-FlattenScenarioOutlineItems';
import { AddTestRunTcRefIdentity1761200000001 } from './migrations/1761200000001-AddTestRunTcRefIdentity';
import { AddAutomationConfigOutlineSelections1761200000002 } from './migrations/1761200000002-AddAutomationConfigOutlineSelections';

// Migrations
import { TestRunReportAttachment } from '../../test-execution/domain/test-run-report-attachment.entity';
import { TestRunReportGeneration } from '../../test-execution/domain/test-run-report-generation.entity';
import { TestRunReportScenario } from '../../test-execution/domain/test-run-report-scenario.entity';
import { TestRunReportSource } from '../../test-execution/domain/test-run-report-source.entity';
import { InitialSchema1704120000000 } from './migrations/1704120000000-InitialSchema';
import { AddPromptTemplatesAndApiKeys1704175800000 } from './migrations/1704175800000-AddPromptTemplatesAndApiKeys';
import { AddPromptBlockPosition1704175900000 } from './migrations/1704175900000-AddPromptBlockPosition';
import { AddCucumberUserColumns1704176000000 } from './migrations/1704176000000-AddCucumberUserColumns';
import { AddPromptVersionToAiChatMessages1704176100000 } from './migrations/1704176100000-AddPromptVersionToAiChatMessages';
import { AddProjectBackupsTable1704176200000 } from './migrations/1704176200000-AddProjectBackupsTable';
import { CreateScheduleTables1746000000000 } from './migrations/1746000000000-CreateScheduleTables';
import { CreateTestSuites1747000000000 } from './migrations/1747000000000-CreateTestSuites';
import { AddCucumberAccessTokenColumn1747000000001 } from './migrations/1747000000001-AddCucumberAccessTokenColumn';
import { AddAutomationTestCoverageToTestCases1748000000000 } from './migrations/1748000000000-AddAutomationTestCoverageToTestCases';
import { ExtendTestRunsForSuiteExecution1749000000000 } from './migrations/1749000000000-ExtendTestRunsForSuiteExecution';
import { AddGithubFieldsToTestSuites1749100000000 } from './migrations/1749100000000-AddGithubFieldsToTestSuites';
import { AddBambooAndBitbucketUrlsToTestSuites1749200000000 } from './migrations/1749200000000-AddBambooAndBitbucketUrlsToTestSuites';
import { AddGithubCheckAndIngestTable1750100000000 } from './migrations/1750100000000-AddGithubCheckAndIngestTable';
import { AddUnmatchedTitlesToTestRunIngests1750200000000 } from './migrations/1750200000000-AddUnmatchedTitlesToTestRunIngests';
import { AddSuiteWorkflowsAndBambooPlans1750300000000 } from './migrations/1750300000000-AddSuiteWorkflowsAndBambooPlans';
import { AlignGenerationProfilesWithPromptShape1750400000000 } from './migrations/1750400000000-AlignGenerationProfilesWithPromptShape';
import { LlmModelCardsAndChatModelSelection1750500000000 } from './migrations/1750500000000-LlmModelCardsAndChatModelSelection';
import { AddSnapshotStepsListToTestRunItems1750600000000 } from './migrations/1750600000000-AddSnapshotStepsListToTestRunItems';
import { AddTestRunBambooBuilds1750600000000 } from './migrations/1750600000000-AddTestRunBambooBuilds';
import { CreateAiChatContextFiles1750700000000 } from './migrations/1750700000000-CreateAiChatContextFiles';
import { AddAiChatIntentState1750900000000 } from './migrations/1750900000000-AddAiChatIntentState';
import { AddBambooTokenToUsers1760000000000 } from './migrations/1760000000000-AddBambooTokenToUsers';
import { DropBambooSuiteUrls1760100000000 } from './migrations/1760100000000-DropBambooSuiteUrls';
import { AddUpdatedAtToRoles1760200000000 } from './migrations/1760200000000-AddUpdatedAtToRoles';
import { AddMissingProjectColumns1760300000000 } from './migrations/1760300000000-AddMissingProjectColumns';
import { CreateTestRunArchivalPolicies1760400000000 } from './migrations/1760400000000-CreateTestRunArchivalPolicies';
import { MoveGithubToProjectAndWorkflow1760500000000 } from './migrations/1760500000000-MoveGithubToProjectAndWorkflow';
import { AddGithubTokenToUsers1760600000000 } from './migrations/1760600000000-AddGithubTokenToUsers';
import { DropGithubInstallationIdFromProjects1760600000001 } from './migrations/1760600000001-DropGithubInstallationIdFromProjects';
import { AddGithubActorUserIdToTestRuns1760600000002 } from './migrations/1760600000002-AddGithubActorUserIdToTestRuns';
import { AddOutlineExecutionStatusesToTestRunItems1760800000000 } from './migrations/1760800000000-AddOutlineExecutionStatusesToTestRunItems';
import { CreateAuditLogs1760900000000 } from './migrations/1760900000000-CreateAuditLogs';
import { CreateTestCaseTags1760900000001 } from './migrations/1760900000001-CreateTestCaseTags';
import { AlignBackupRestoreTables1760900000002 } from './migrations/1760900000002-AlignBackupRestoreTables';
import { EnableTrigramSearch1760900000003 } from './migrations/1760900000003-EnableTrigramSearch';
import { AddTestCaseDescription1760900000004 } from './migrations/1760900000004-AddTestCaseDescription';
import { AddTestCaseSequence1760900000005 } from './migrations/1760900000005-AddTestCaseSequence';
import { DropUserJiraBaseUrl1760900000006 } from './migrations/1760900000006-DropUserJiraBaseUrl';
import { RemoveLlmBaseUrlAndLegacyProviders1760900000006 } from './migrations/1760900000006-RemoveLlmBaseUrlAndLegacyProviders';
import { AddTestRunExecutions1760900000007 } from './migrations/1760900000007-AddTestRunExecutions';
import { RemoveBambooIntegration1761000000000 } from './migrations/1761000000000-RemoveBambooIntegration';
import { AddTestRunAutomationConfigurations1761000000001 } from './migrations/1761000000001-AddTestRunAutomationConfigurations';
import { AddTestRunNotificationConfigs1761300000000 } from './migrations/1761300000000-AddTestRunNotificationConfigs';
import { AddRunScopedExecutionLayout1761500000000 } from './migrations/1761500000000-AddRunScopedExecutionLayout';
import { AddStepIdentityToTestRunArtifacts1791417600000 } from './migrations/1791417600000-AddStepIdentityToTestRunArtifacts';
import { AddSnapshotBackgroundToTestRuns1791504000000 } from './migrations/1791504000000-AddSnapshotBackgroundToTestRuns';
import { NormalizeTestRunStepStatuses1791600000000 } from './migrations/1791600000000-NormalizeTestRunStepStatuses';
import { CreateTestRunReports1793400000000 } from './migrations/1793400000000-CreateTestRunReports';

export interface DatabaseConnectionConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
}

export const DATABASE_ENTITIES = [
  Dashboard, DashboardPreference, ProjectTestCoverageSnapshot,
  Project,
  Folder,
  TestCase,
  TestCaseMetadata,
  Tag,
  TestRun,
  TestRunItem,
  TestRunArtifact,
  TestRunSnapshot,
  TestRunIngest,
  TestRunExecution,
  TestRunAutomationConfig,
  TestRunConfiguredTestCase,
  TestCaseTrashRemoval,
  TestRunNotificationConfig,
  ProjectGoogleChatNotificationSettings,
  User,
  ProjectMember,
  Role,
  GenerationProfile,
  KnowledgeDocument,
  AiChatSession,
  AiChatMessage,
  AiChatFeedback,
  AiChatContextFile,
  AuditLog,
  ProjectBackup,
  PromptVersion,
  PromptBlock,
  ApiKey,
  Schedule,
  ScheduleExecution,
  TestRunArchivalPolicyEntity,
  TestSuite,
  TestSuiteWorkflow,
  LlmModelCard,
  LlmPlatformSettings,
  ProjectDashboardAutomationTestRun,
  ProjectAutomationReportingSettings,
  ProjectAutomationFailureRateSnapshot,
  ProjectAutomationFailureRateSnapshotSource,
  TestRunReportSource,
  TestRunReportGeneration,
  TestRunReportScenario,
  TestRunReportAttachment,
];

export const DATABASE_MIGRATIONS = [
  RepairCucumberMigrationSkips1793600000000,
  CreateDashboards1761400000000,
  CreateTestCoverageSnapshots1761500000000,
  IndexTestCaseHealthEvidence1761600000000,
  InitialSchema1704120000000,
  AddPromptTemplatesAndApiKeys1704175800000,
  AddPromptBlockPosition1704175900000,
  AddCucumberUserColumns1704176000000,
  AddPromptVersionToAiChatMessages1704176100000,
  AddProjectBackupsTable1704176200000,
  CreateScheduleTables1746000000000,
  CreateTestSuites1747000000000,
  AddCucumberAccessTokenColumn1747000000001,
  AddAutomationTestCoverageToTestCases1748000000000,
  ExtendTestRunsForSuiteExecution1749000000000,
  AddGithubFieldsToTestSuites1749100000000,
  AddBambooAndBitbucketUrlsToTestSuites1749200000000,
  AddGithubCheckAndIngestTable1750100000000,
  AddUnmatchedTitlesToTestRunIngests1750200000000,
  AddSuiteWorkflowsAndBambooPlans1750300000000,
  AlignGenerationProfilesWithPromptShape1750400000000,
  LlmModelCardsAndChatModelSelection1750500000000,
  AddTestRunBambooBuilds1750600000000,
  AddSnapshotStepsListToTestRunItems1750600000000,
  CreateAiChatContextFiles1750700000000,
  AddAiChatIntentState1750900000000,
  AddBambooTokenToUsers1760000000000,
  DropBambooSuiteUrls1760100000000,
  AddUpdatedAtToRoles1760200000000,
  AddMissingProjectColumns1760300000000,
  CreateTestRunArchivalPolicies1760400000000,
  MoveGithubToProjectAndWorkflow1760500000000,
  AddGithubTokenToUsers1760600000000,
  DropGithubInstallationIdFromProjects1760600000001,
  AddGithubActorUserIdToTestRuns1760600000002,
  AddOutlineExecutionStatusesToTestRunItems1760800000000,
  CreateAuditLogs1760900000000,
  CreateTestCaseTags1760900000001,
  AlignBackupRestoreTables1760900000002,
  EnableTrigramSearch1760900000003,
  AddTestCaseDescription1760900000004,
  AddTestCaseSequence1760900000005,
  RemoveLlmBaseUrlAndLegacyProviders1760900000006,
  DropUserJiraBaseUrl1760900000006,
  AddTestRunExecutions1760900000007,
  RemoveBambooIntegration1761000000000,
  AddTestRunAutomationConfigurations1761000000001,
  AddProjectAutomationFailureRateReporting1761100000000,
  FlattenScenarioOutlineItems1761200000000,
  AddTestRunTcRefIdentity1761200000001,
  AddAutomationConfigOutlineSelections1761200000002,
  AddTestRunNotificationConfigs1761300000000,
  AddRunScopedExecutionLayout1761500000000,
  AddStepIdentityToTestRunArtifacts1791417600000,
  AddSnapshotBackgroundToTestRuns1791504000000,
  NormalizeTestRunStepStatuses1791600000000,
  PersistExecutionLayoutJobIds1791700000000,
  AddDriftedRefsToTestRunIngests1791700000001,
  AddIngestDiagnostics1791700000002,
  AddBuildAttempts1791800000000,
  TrackAttemptReportFailures1793000000000,
  NativeGithubIngestProvenance1793100000000,
  VersionCoverageSnapshots1793200000000,
  AddGithubDispatchAttempt1793300000000,
  CreateTestRunReports1793400000000,
  AddErrorRateBuildExclusions1793500000000,
  AddTestCaseTrash1793600000000,
  IndexTrashRemovalsByRun1793600000001,
  RemoveCucumberStudio1793700000000,
];

export function createDatabaseOptions(
  config: DatabaseConnectionConfig,
): DataSourceOptions {
  return {
    type: 'postgres',
    ...config,
    entities: DATABASE_ENTITIES,
    migrations: DATABASE_MIGRATIONS,
    synchronize: false,
    migrationsRun: true,
    logging: false,
  };
}
