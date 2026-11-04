import { DashboardsModule } from './dashboards/dashboards.module';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { ConfigModule } from '@nestjs/config';
import { CacheModule } from '@nestjs/cache-manager';
import { DatabaseModule } from './database/database.module';
import { ProjectsModule } from './projects/projects.module';
import { FoldersModule } from './folders/folders.module';
import { TestCasesModule } from './test-cases/test-cases.module';
import { TagsModule } from './tags/tags.module';
import { TestRunsModule } from './test-runs/test-runs.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { EmbeddingModule } from './embedding/embedding.module';
import { JiraModule } from './jira/jira.module';
import { AiGenerationModule } from './ai-generation/ai-generation.module';
import { GenerationProfilesModule } from './generation-profiles/generation-profiles.module';
import { ProductKnowledgeModule } from './product-knowledge/product-knowledge.module';
import { AiChatModule } from './ai-chat/ai-chat.module';
import { GuardsModule } from './common/guards/guards.module';
import { AuditLogModule } from './audit-log/audit-log.module';
import { CucumberImportModule } from './cucumber-import/cucumber-import.module';
import { PromptTemplatesModule } from './prompt-templates/prompt-templates.module';
import { ProjectBackupsModule } from './project-backups/project-backups.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { TestSuitesModule } from './test-suites/test-suites.module';
import { GithubModule } from './github/github.module';
import { LlmModelCardsModule } from './llm-model-cards/llm-model-cards.module';
import { QaReportsStorageModule } from './storage/qa-reports-storage.module';
import { ArchivalModule } from './archival/archival.module';
import { AutomationReportingModule } from './automation-reporting/automation-reporting.module';
import { AutomationHealthCheckModule } from './automation-health-check/automation-health-check.module';
import { PlatformModule } from './platform/platform.module';
import { IdentityModule } from './identity/identity.module';
import { TestManagementModule } from './test-management/test-management.module';
import { TestExecutionModule } from './test-execution/test-execution.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { ReviewModule } from './review/review.module';
import { TestRunReportsModule } from './test-run-reports/test-run-reports.module';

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
    GuardsModule,
    AuditLogModule,
    RolesModule,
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
    UsersModule,
    ProjectsModule,
    FoldersModule,
    TestCasesModule,
    TagsModule,
    TestRunsModule,
    TestSuitesModule,
    GithubModule,
  ],
})
export class AppModule {}
