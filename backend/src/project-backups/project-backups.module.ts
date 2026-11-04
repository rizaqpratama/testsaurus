import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AiChatFeedback } from '../ai-chat/ai-chat-feedback.entity';
import { AiChatMessage } from '../ai-chat/ai-chat-message.entity';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { AuditLog } from '../audit-log/audit-log.entity';
import { ProjectAutomationReportingSettings } from '../automation-reporting/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../automation-reporting/project-dashboard-automation-test-run.entity';
import { DashboardsModule } from '../dashboards/dashboards.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { GenerationProfile } from '../generation-profiles/generation-profile.entity';
import { ProjectMember } from '../identity/domain/project-member.entity';
import { Role } from '../identity/domain/role.entity';
import { User } from '../identity/domain/user.entity';
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { StorageModule } from '../storage/storage.module';
import { Folder } from '../test-management/domain/folder.entity';
import { Project } from '../test-management/domain/project.entity';
import { Tag } from '../test-management/domain/tag.entity';
import { TestCase } from '../test-management/domain/test-case.entity';
import { TestSuiteWorkflow } from '../test-management/domain/test-suite-workflow.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../test-runs/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { ProjectBackupExecutor } from './project-backup-executor';
import { ProjectBackup } from './project-backup.entity';
import { ProjectBackupsController } from './project-backups.controller';
import { ProjectBackupsService } from './project-backups.service';

@Module({
  imports: [
    DashboardsModule,
    TypeOrmModule.forFeature([
      ProjectBackup,
      Project,
      Folder,
      TestCase,
      Tag,
      TestRun,
      TestRunItem,
      TestRunArtifact,
      TestRunExecution,
      TestRunAutomationConfig,
      TestRunConfiguredTestCase,
      TestSuiteWorkflow,
      KnowledgeDocument,
      AiChatSession,
      AiChatMessage,
      AiChatFeedback,
      AuditLog,
      ProjectMember,
      User,
      Role,
      GenerationProfile,
      ProjectDashboardAutomationTestRun,
      ProjectAutomationReportingSettings,
    ]),
    StorageModule,
    ProductKnowledgeModule,
    EmbeddingModule,
  ],
  controllers: [ProjectBackupsController],
  providers: [ProjectBackupsService, ProjectBackupExecutor],
  exports: [ProjectBackupsService],
})
export class ProjectBackupsModule {}
