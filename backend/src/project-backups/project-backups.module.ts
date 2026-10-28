import { TestRunReportsModule } from '../test-run-reports/test-run-reports.module';
import { DashboardsModule } from '../dashboards/dashboards.module';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectBackup } from './project-backup.entity';
import { ProjectBackupsController } from './project-backups.controller';
import { ProjectBackupsService } from './project-backups.service';
import { ProjectBackupExecutor } from './project-backup-executor';
import { Project } from '../projects/project.entity';
import { Folder } from '../folders/folder.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { Tag } from '../tags/tag.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunAutomationConfig } from '../test-runs/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { AiChatSession } from '../ai-chat/ai-chat-session.entity';
import { AiChatMessage } from '../ai-chat/ai-chat-message.entity';
import { AiChatFeedback } from '../ai-chat/ai-chat-feedback.entity';
import { AuditLog } from '../audit-log/audit-log.entity';
import { ProjectMember } from '../users/project-member.entity';
import { User } from '../users/user.entity';
import { Role } from '../roles/role.entity';
import { GenerationProfile } from '../generation-profiles/generation-profile.entity';
import { StorageModule } from '../storage/storage.module';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { ProjectDashboardAutomationTestRun } from '../automation-reporting/project-dashboard-automation-test-run.entity';
import { ProjectAutomationReportingSettings } from '../automation-reporting/project-automation-reporting-settings.entity';

@Module({
  imports: [
    DashboardsModule,
    TestRunReportsModule,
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
