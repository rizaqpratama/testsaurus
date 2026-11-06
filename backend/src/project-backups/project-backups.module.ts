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
import { KnowledgeDocument } from '../product-knowledge/knowledge-document.entity';
import { ProductKnowledgeModule } from '../product-knowledge/product-knowledge.module';
import { StorageModule } from '../platform/public/storage.module';
import { TestManagementModule } from '../test-management/test-management.module';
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
    TestManagementModule,
    DashboardsModule,
    TypeOrmModule.forFeature([
      ProjectBackup,
      TestRun,
      TestRunItem,
      TestRunArtifact,
      TestRunExecution,
      TestRunAutomationConfig,
      TestRunConfiguredTestCase,
      KnowledgeDocument,
      AiChatSession,
      AiChatMessage,
      AiChatFeedback,
      AuditLog,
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
