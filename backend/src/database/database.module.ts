import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QueryLogger } from './query.logger';
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestCaseMetadata } from '../test-cases/test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunSnapshot } from '../test-runs/test-run-snapshot.entity';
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
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestSuiteBambooPlan } from '../test-suites/test-suite-bamboo-plan.entity';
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
import { AddSuiteWorkflowsAndBambooPlans1750300000000 } from './migrations/1750300000000-AddSuiteWorkflowsAndBambooPlans';
import { AlignGenerationProfilesWithPromptShape1750400000000 } from './migrations/1750400000000-AlignGenerationProfilesWithPromptShape';
import { LlmModelCardsAndChatModelSelection1750500000000 } from './migrations/1750500000000-LlmModelCardsAndChatModelSelection';
import { AddSnapshotStepsListToTestRunItems1750600000000 } from './migrations/1750600000000-AddSnapshotStepsListToTestRunItems';
import { CreateAiChatContextFiles1750700000000 } from './migrations/1750700000000-CreateAiChatContextFiles';
import { LlmModelCard } from '../llm-model-cards/llm-model-card.entity';
import { LlmPlatformSettings } from '../llm-model-cards/llm-platform-settings.entity';
import { WorkflowRun } from '../workflows/entities/workflow-run.entity';
import { WorkflowRunEventEntity } from '../workflows/entities/workflow-run-event.entity';
import { WorkflowRunNodeExecution } from '../workflows/entities/workflow-run-node-execution.entity';
import { WorkflowDefinitionEntity } from '../workflows/entities/workflow-definition.entity';
import { WorkflowNodeEntity } from '../workflows/entities/workflow-node.entity';
import { WorkflowEdgeEntity } from '../workflows/entities/workflow-edge.entity';
import { WorkflowNodePromptBindingEntity } from '../workflows/entities/workflow-node-prompt-binding.entity';
import { CreateWorkflowRuntimeTables1750800000000 } from './migrations/1750800000000-CreateWorkflowRuntimeTables';
import { AddAiChatIntentState1750900000000 } from './migrations/1750900000000-AddAiChatIntentState';
import { CreateWorkflowMetadataTables1751000000000 } from './migrations/1751000000000-CreateWorkflowMetadataTables';

const MIGRATIONS = [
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
  AddSuiteWorkflowsAndBambooPlans1750300000000,
  AlignGenerationProfilesWithPromptShape1750400000000,
  LlmModelCardsAndChatModelSelection1750500000000,
  AddSnapshotStepsListToTestRunItems1750600000000,
  CreateAiChatContextFiles1750700000000,
  CreateWorkflowRuntimeTables1750800000000,
  AddAiChatIntentState1750900000000,
  CreateWorkflowMetadataTables1751000000000,
];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => {
        const isProduction = config.get('NODE_ENV') === 'production';
        return {
          type: 'postgres',
          host: config.get('DB_HOST', 'localhost'),
          port: config.get<number>('DB_PORT', 5432),
          username: config.get('DB_USERNAME', 'testsaurus_dev'),
          password: config.get('DB_PASSWORD', 'testsaurus_dev'),
          database: config.get('DB_NAME', 'testsaurus'),
          entities: [Project, Folder, TestCase, TestCaseMetadata, Tag, TestRun, TestRunItem, TestRunArtifact, TestRunSnapshot, User, ProjectMember, Role, GenerationProfile, KnowledgeDocument, AiChatSession, AiChatMessage, AiChatFeedback, AiChatContextFile, AuditLog, ProjectBackup, CucumberMigrationSkip, PromptVersion, PromptBlock, ApiKey, Schedule, ScheduleExecution, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan, LlmModelCard, LlmPlatformSettings, WorkflowRun, WorkflowRunEventEntity, WorkflowRunNodeExecution, WorkflowDefinitionEntity, WorkflowNodeEntity, WorkflowEdgeEntity, WorkflowNodePromptBindingEntity],
          migrations: MIGRATIONS,
          synchronize: false,
          migrationsRun: true,
          logger: !isProduction ? new QueryLogger() : undefined,
          logging: false,
        };
      },
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
