import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiChatModule } from './ai-chat/ai-chat.module';
import { AiGenerationModule } from './ai-generation/ai-generation.module';
import { AppController } from './app.controller';
import { ArchivalModule } from './archival/archival.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AuditAutomationHealthFacade } from './audit-log/public/audit-automation-health.facade';
import { AutomationReportingModule } from './automation-reporting/automation-reporting.module';
import { DashboardsModule } from './dashboards/dashboards.module';
import { DatabaseModule } from './database/database.module';
import { EmbeddingModule } from './embedding/embedding.module';
import { GenerationProfilesModule } from './generation-profiles/generation-profiles.module';
import { GithubModule } from './github/github.module';
import { IdentityModule } from './identity/identity.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { JiraModule } from './jira/jira.module';
import { LlmModelCardsModule } from './llm-model-cards/llm-model-cards.module';
import { PlatformModule } from './platform/platform.module';
import { ProductKnowledgeModule } from './product-knowledge/product-knowledge.module';
import { ProjectBackupsModule } from './project-backups/project-backups.module';
import { PromptTemplatesModule } from './prompt-templates/prompt-templates.module';
import { ReviewModule } from './review/review.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { QaReportsStorageModule } from './storage/qa-reports-storage.module';
import { ExecutionAutomationHealthFacade } from './test-execution/public/execution-automation-health.facade';
import { TestExecutionModule } from './test-execution/test-execution.module';
import { AutomationHealthCheckModule } from './test-management/automation-health-check.module';
import { CoverageReportingModule } from './test-management/coverage-reporting.module';
import { AutomationHealthEvidenceRegistry } from './test-management/public/automation-health-evidence.registry';
import { TestManagementModule } from './test-management/test-management.module';
import { TestRunReportsModule } from './test-run-reports/test-run-reports.module';
import { TestRunsModule } from './test-runs/test-runs.module';
const AUTOMATION_HEALTH_REGISTRATION = Symbol('AutomationHealthRegistration');

@Module({
  providers: [{
    provide: AUTOMATION_HEALTH_REGISTRATION,
    inject: [AutomationHealthEvidenceRegistry, ExecutionAutomationHealthFacade, AuditAutomationHealthFacade],
    useFactory: (registry: AutomationHealthEvidenceRegistry, execution: ExecutionAutomationHealthFacade, audit: AuditAutomationHealthFacade) => {
      registry.register(execution, audit); return true;
    },
  }],
  controllers: [AppController],
  imports: [
    // ARCH-01 foundation: legacy wiring stays until the owning context migrates.
    PlatformModule,
    IdentityModule,
    TestManagementModule,
    TestExecutionModule,
    IntelligenceModule,
    ConfigModule.forRoot({ isGlobal: true }),
    CacheModule.register({ isGlobal: true }),
    QaReportsStorageModule,
    DatabaseModule,
    DashboardsModule,
    AuditLogModule,
    EmbeddingModule,
    JiraModule,
    SchedulerModule,
    ArchivalModule,
    AutomationReportingModule,
    AutomationHealthCheckModule,
    CoverageReportingModule,
    ReviewModule,
    TestRunReportsModule,
    ProjectBackupsModule,
    GenerationProfilesModule,
    ProductKnowledgeModule,
    AiGenerationModule,
    PromptTemplatesModule,
    LlmModelCardsModule,
    AiChatModule,
    TestRunsModule,
    GithubModule,
  ],
})
export class AppModule {}
