import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiChatModule } from './ai-chat/ai-chat.module';
import { AiGenerationModule } from './ai-generation/ai-generation.module';
import { AppController } from './app.controller';
import { ArchivalModule } from './archival/archival.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { AutomationHealthCheckModule } from './automation-health-check/automation-health-check.module';
import { AutomationReportingModule } from './automation-reporting/automation-reporting.module';
import { CucumberImportModule } from './cucumber-import/cucumber-import.module';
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
import { ProjectsModule } from './projects/projects.module';
import { PromptTemplatesModule } from './prompt-templates/prompt-templates.module';
import { ReviewModule } from './review/review.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { QaReportsStorageModule } from './storage/qa-reports-storage.module';
import { TestCasesModule } from './test-cases/test-cases.module';
import { TestExecutionModule } from './test-execution/test-execution.module';
import { TestManagementModule } from './test-management/test-management.module';
import { TestRunReportsModule } from './test-run-reports/test-run-reports.module';
import { TestRunsModule } from './test-runs/test-runs.module';

@Module({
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
    CucumberImportModule,
    SchedulerModule,
    ArchivalModule,
    AutomationReportingModule,
    AutomationHealthCheckModule,
    ReviewModule,
    TestRunReportsModule,
    ProjectBackupsModule,
    GenerationProfilesModule,
    ProductKnowledgeModule,
    AiGenerationModule,
    PromptTemplatesModule,
    LlmModelCardsModule,
    AiChatModule,
    ProjectsModule,
    TestCasesModule,
    TestRunsModule,
    GithubModule,
  ],
})
export class AppModule {}
