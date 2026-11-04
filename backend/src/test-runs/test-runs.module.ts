import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { Project } from '../projects/project.entity';
import { TestRunsService } from './test-runs.service';
import { TestRunsController } from './test-runs.controller';
import { StorageModule } from '../storage/storage.module';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { JiraModule } from '../jira/jira.module';
import { UsersModule } from '../users/users.module';
import { GithubModule } from '../github/github.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { Schedule } from '../scheduler/entities/schedule.entity';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { GithubDispatchScheduleService } from './github-dispatch-schedule.service';
import { GithubTestRunDispatchExecutor } from './github-test-run-dispatch.executor';
import { HungBuildCleanupExecutor } from './hung-build-cleanup.executor';
import { HungBuildCleanupScheduleBootstrapService } from './hung-build-cleanup-schedule-bootstrap.service';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import { ProjectGoogleChatNotificationSettings } from './project-google-chat-notification-settings.entity';
import { TestRunNotificationService } from './test-run-notification.service';
import { ProjectGoogleChatNotificationService } from './project-google-chat-notification.service';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { ProjectGoogleChatNotificationsController } from './project-google-chat-notifications.controller';
import { IntegrationCredentialsCryptoService } from '../common/crypto/integration-credentials-crypto.service';
import { TestRunReportsModule } from '../test-run-reports/test-run-reports.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TestRun,
      TestRunItem,
      TestRunArtifact,
      TestRunSnapshot,
      TestRunIngest,
      TestRunExecution,
      TestRunAutomationConfig,
      TestRunConfiguredTestCase,
      TestCase,
      TestSuite,
      TestSuiteWorkflow,
      Project,
      Schedule,
      ScheduleExecution,
      TestRunNotificationConfig,
      ProjectGoogleChatNotificationSettings,
    ]),
    StorageModule,
    AuditLogModule,
    JiraModule,
    UsersModule,
    GithubModule,
    SchedulerModule,
    forwardRef(() => TestRunReportsModule),
  ],
  controllers: [TestRunsController, ProjectGoogleChatNotificationsController],
  providers: [
    TestRunsService,
    GithubDispatchScheduleService,
    GithubTestRunDispatchExecutor,
    HungBuildCleanupExecutor,
    HungBuildCleanupScheduleBootstrapService,
    ProjectGoogleChatNotificationService,
    TestRunNotificationService,
    GoogleChatNotificationService,
    IntegrationCredentialsCryptoService,
  ],
  exports: [TestRunsService],
})
export class TestRunsModule {}
