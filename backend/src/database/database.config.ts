import { RequireManualRepairPublication1791920000000 } from './migrations/1791920000000-RequireManualRepairPublication';
import { RetainHistoricalBuildCoverage1791910000000 } from './migrations/1791910000000-RetainHistoricalBuildCoverage';
import { OneRepairInvestigationPerBuild1791900000000 } from './migrations/1791900000000-OneRepairInvestigationPerBuild';
import { ReserveRepairCasesPerBuild1791890000000 } from './migrations/1791890000000-ReserveRepairCasesPerBuild';
import { UsePlatformRepairPublishing1791880000000 } from './migrations/1791880000000-UsePlatformRepairPublishing';
import { ScheduleAndRecoverAutomationRepairs1791870000000 } from './migrations/1791870000000-ScheduleAndRecoverAutomationRepairs';
import { Dashboard, DashboardPreference } from '../dashboards/dashboard.entity';
import { CreateDashboards1761400000000 } from './migrations/1761400000000-CreateDashboards';
import { ProjectTestCoverageSnapshot } from '../coverage-reporting/project-test-coverage-snapshot.entity';
import { CreateTestCoverageSnapshots1761500000000 } from './migrations/1761500000000-CreateTestCoverageSnapshots';
import { IndexTestCaseHealthEvidence1761600000000 } from './migrations/1761600000000-IndexTestCaseHealthEvidence';
import type { DataSourceOptions } from 'typeorm';

// entities
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunSnapshot } from '../test-runs/test-run-snapshot.entity';
import { TestRunIngest } from '../test-runs/test-run-ingest.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunAutomationConfig } from '../test-runs/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestRunNotificationConfig } from '../test-runs/test-run-notification-config.entity';
import { ProjectGoogleChatNotificationSettings } from '../test-runs/project-google-chat-notification-settings.entity';
import { User } from '../users/user.entity';
import { ProjectMember } from '../users/project-member.entity';
import { Role } from '../roles/role.entity';
import { GenerationProfile } from '../generation-profiles/generation-profile.entity';
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { AiChatMessage } from '../ai-chat/ai-chat-message.entity';
import { AiChatFeedback } from '../ai-chat/ai-chat-feedback.entity';
import { AiChatContextFile } from '../ai-chat/ai-chat-context-file.entity';
import { AuditLog } from '../audit-log/audit-log.entity';
import { CucumberMigrationSkip } from '../cucumber-import/cucumber-migration-skip.entity';
import { PromptVersion } from '../prompt-templates/prompt-version.entity';
import { PromptBlock } from '../prompt-templates/prompt-block.entity';
import { ApiKey } from '../users/api-key.entity';
import { ProjectBackup } from '../project-backups/project-backup.entity';
import { Schedule } from '../scheduler/entities/schedule.entity';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { TestRunArchivalPolicyEntity } from '../archival/test-run-archival-policy.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { LlmModelCard } from '../llm-model-cards/llm-model-card.entity';
import { LlmPlatformSettings } from '../llm-model-cards/llm-platform-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../automation-reporting/project-dashboard-automation-test-run.entity';
import { ProjectAutomationReportingSettings } from '../automation-reporting/project-automation-reporting-settings.entity';
import { ProjectAutomationFailureRateSnapshot } from '../automation-reporting/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from '../automation-reporting/project-automation-failure-rate-source.entity';
import { AddProjectAutomationFailureRateReporting1761100000000 } from './migrations/1761100000000-AddProjectAutomationFailureRateReporting';
import { FlattenScenarioOutlineItems1761200000000 } from './migrations/1761200000000-FlattenScenarioOutlineItems';
import { AddTestRunTcRefIdentity1761200000001 } from './migrations/1761200000001-AddTestRunTcRefIdentity';
import { AddAutomationConfigOutlineSelections1761200000002 } from './migrations/1761200000002-AddAutomationConfigOutlineSelections';

// Migrations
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
import { AddTestRunBambooBuilds1750600000000 } from './migrations/1750600000000-AddTestRunBambooBuilds';
import { AddSnapshotStepsListToTestRunItems1750600000000 } from './migrations/1750600000000-AddSnapshotStepsListToTestRunItems';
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
import { RemoveLlmBaseUrlAndLegacyProviders1760900000006 } from './migrations/1760900000006-RemoveLlmBaseUrlAndLegacyProviders';
import { DropUserJiraBaseUrl1760900000006 } from './migrations/1760900000006-DropUserJiraBaseUrl';
import { AddTestRunExecutions1760900000007 } from './migrations/1760900000007-AddTestRunExecutions';
import { RemoveBambooIntegration1761000000000 } from './migrations/1761000000000-RemoveBambooIntegration';
import { AddTestRunAutomationConfigurations1761000000001 } from './migrations/1761000000001-AddTestRunAutomationConfigurations';
import { AddTestRunNotificationConfigs1761300000000 } from './migrations/1761300000000-AddTestRunNotificationConfigs';
import { AddRunScopedExecutionLayout1761500000000 } from './migrations/1761500000000-AddRunScopedExecutionLayout';
import { AddStepIdentityToTestRunArtifacts1791417600000 } from './migrations/1791417600000-AddStepIdentityToTestRunArtifacts';
import { AddSnapshotBackgroundToTestRuns1791504000000 } from './migrations/1791504000000-AddSnapshotBackgroundToTestRuns';
import { NormalizeTestRunStepStatuses1791600000000 } from './migrations/1791600000000-NormalizeTestRunStepStatuses';
import { AutomationRepairJob } from '../automation-repairs/automation-repair-job.entity';
import { AutomationRepairJobEvent } from '../automation-repairs/automation-repair-job-event.entity';
import { CreateAutomationRepairJobs1791700000000 } from './migrations/1791700000000-CreateAutomationRepairJobs';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from '../automation-repairs/automation-repair-settings.entity';
import { AutomationRepairAttempt } from '../automation-repairs/automation-repair-attempt.entity';
import { RecordAutomationRepairAttempts1791840000000 } from './migrations/1791840000000-RecordAutomationRepairAttempts';
import { TriageAutomationRepairs1791860000000 } from './migrations/1791860000000-TriageAutomationRepairs';
import { DeduplicateRepairJobs1791850000000 } from './migrations/1791850000000-DeduplicateRepairJobs';
import { RemoveProjectRepairPause1791830000000 } from './migrations/1791830000000-RemoveProjectRepairPause';
import { OptInRepairPerTestRun1791820000000 } from './migrations/1791820000000-OptInRepairPerTestRun';
import { UseWorkflowRepairRepositories1791810000000 } from './migrations/1791810000000-UseWorkflowRepairRepositories';
import { ConfigureAutomationRepairs1791800000000 } from './migrations/1791800000000-ConfigureAutomationRepairs';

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
  CucumberMigrationSkip,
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
  AutomationRepairJob,
  AutomationRepairAttempt,
  AutomationRepairJobEvent,
  AutomationRepairSettingsEntity,
  AutomationRepairWorker,
];

export const DATABASE_MIGRATIONS = [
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
  CreateAutomationRepairJobs1791700000000,
  ConfigureAutomationRepairs1791800000000,
  UseWorkflowRepairRepositories1791810000000,
  OptInRepairPerTestRun1791820000000,
  RemoveProjectRepairPause1791830000000,
  RecordAutomationRepairAttempts1791840000000,
  DeduplicateRepairJobs1791850000000,
  TriageAutomationRepairs1791860000000,
  ScheduleAndRecoverAutomationRepairs1791870000000,
  UsePlatformRepairPublishing1791880000000,
  ReserveRepairCasesPerBuild1791890000000,
  OneRepairInvestigationPerBuild1791900000000,
  RetainHistoricalBuildCoverage1791910000000,
  RequireManualRepairPublication1791920000000,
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
