import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { GithubModule } from '../github/github.module';
import { IdentityModule } from '../identity/identity.module';
import { JiraModule } from '../jira/jira.module';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { Schedule } from '../scheduler/entities/schedule.entity';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { StorageModule } from '../storage/storage.module';
import { JiraCommentRenderer } from '../test-execution/adapters/issue-tracker/jira-comment-renderer';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunReportsModule } from '../test-run-reports/test-run-reports.module';
import { GithubDispatchScheduleService } from './github-dispatch-schedule.service';
import { GithubTestRunDispatchExecutor } from './github-test-run-dispatch.executor';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { HungBuildCleanupScheduleBootstrapService } from './hung-build-cleanup-schedule-bootstrap.service';
import { HungBuildCleanupExecutor } from './hung-build-cleanup.executor';
import { ProjectGoogleChatNotificationSettings } from './project-google-chat-notification-settings.entity';
import { ProjectGoogleChatNotificationService } from './project-google-chat-notification.service';
import { ProjectGoogleChatNotificationsController } from './project-google-chat-notifications.controller';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunNotificationConfig } from './test-run-notification-config.entity';
import { TestRunNotificationService } from './test-run-notification.service';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRun } from './test-run.entity';
import { TestRunsController } from './test-runs.controller';
import { TestRunsService } from './test-runs.service';

@Module({
  imports: [
    TestManagementModule,
    TypeOrmModule.forFeature([
      TestRun,
      TestRunItem,
      TestRunArtifact,
      TestRunSnapshot,
      TestRunIngest,
      TestRunExecution,
      TestRunAutomationConfig,
      TestRunConfiguredTestCase,
      Schedule,
      ScheduleExecution,
      TestRunNotificationConfig,
      ProjectGoogleChatNotificationSettings,
    ]),
    StorageModule,
    AuditLogModule,
    JiraModule,
    IdentityModule,
    GithubModule,
    SchedulerModule,
    forwardRef(() => TestRunReportsModule),
  ],
  controllers: [TestRunsController, ProjectGoogleChatNotificationsController],
  providers: [
    TestRunsService,
    JiraCommentRenderer,
    GithubDispatchScheduleService,
    GithubTestRunDispatchExecutor,
    HungBuildCleanupExecutor,
    HungBuildCleanupScheduleBootstrapService,
    ProjectGoogleChatNotificationService,
    TestRunNotificationService,
    GoogleChatNotificationService,
  ],
  exports: [TestRunsService],
})
export class TestRunsModule {}
