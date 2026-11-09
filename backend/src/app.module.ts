import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { IdentityAuditActivityFacade } from './identity/public/identity-audit-activity.facade';
import { IntelligenceProjectBackupFacade } from './intelligence/public/intelligence-project-backup.facade';
import { DatabaseModule } from './platform/database/database.module';
import { GithubModule } from './github/github.module';
import { IdentityModule } from './identity/identity.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { JiraModule } from './jira/jira.module';
import { PlatformModule } from './platform/platform.module';
import { ProjectBackupsModule } from './test-management/backup/project-backups.module';
import { ReviewModule } from './review/review.module';
import { SchedulerModule } from './platform/scheduling/scheduler.module';
import { QaReportsStorageModule } from './platform/public/qa-reports-storage.module';
import { ExecutionAutomationHealthFacade } from './test-execution/public/execution-automation-health.facade';
import { ExecutionProjectBackupFacade } from './test-execution/public/execution-project-backup.facade';
import { TestExecutionModule } from './test-execution/test-execution.module';
import { AutomationHealthCheckModule } from './test-management/automation-health-check.module';
import { CoverageReportingModule } from './test-management/coverage-reporting.module';
import { AutomationHealthEvidenceRegistry } from './test-management/public/automation-health-evidence.registry';
import { TestManagementModule } from './test-management/test-management.module';
import { ProjectBackupParticipants } from './test-management/public/project-backup-participants';
const AUTOMATION_HEALTH_REGISTRATION = Symbol('AutomationHealthRegistration');
const BACKUP_PARTICIPANT_REGISTRATION = Symbol('BackupParticipantRegistration');

@Module({
  providers: [{
    provide: AUTOMATION_HEALTH_REGISTRATION,
    inject: [AutomationHealthEvidenceRegistry, ExecutionAutomationHealthFacade, IdentityAuditActivityFacade],
    useFactory: (registry: AutomationHealthEvidenceRegistry, execution: ExecutionAutomationHealthFacade, audit: IdentityAuditActivityFacade) => {
      registry.register(execution, audit); return true;
    },
  }, {
    provide: BACKUP_PARTICIPANT_REGISTRATION,
    inject: [ProjectBackupParticipants, ExecutionProjectBackupFacade, IntelligenceProjectBackupFacade],
    useFactory: (registry: ProjectBackupParticipants, execution: ExecutionProjectBackupFacade, intelligence: IntelligenceProjectBackupFacade) => {
      registry.register(execution, intelligence); return true;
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
    JiraModule,
    SchedulerModule,
    AutomationHealthCheckModule,
    CoverageReportingModule,
    ReviewModule,
    ProjectBackupsModule,
    GithubModule,
  ],
})
export class AppModule {}
