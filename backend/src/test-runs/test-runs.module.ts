import { Module } from '@nestjs/common';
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
import { TestRunReader } from '../test-execution/domain/test-run-reader';
import { TestRunReportLifecycle } from '../test-execution/domain/test-run-report-lifecycle';
import { TestRunReportAttachment } from '../test-execution/domain/test-run-report-attachment.entity';
import { TestRunReportGeneration } from '../test-execution/domain/test-run-report-generation.entity';
import { TestRunReportSource } from '../test-execution/domain/test-run-report-source.entity';
import { TestManagementModule } from '../test-management/test-management.module';
import { GithubTestRunDispatchExecutor } from './github-test-run-dispatch.executor';
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { HungBuildCleanupScheduleBootstrapService } from './hung-build-cleanup-schedule-bootstrap.service';
import { HungBuildCleanupExecutor } from './hung-build-cleanup.executor';
import { ProjectGoogleChatNotificationSettings } from '../test-execution/domain/project-google-chat-notification-settings.entity';
import { ProjectGoogleChatNotificationService } from './project-google-chat-notification.service';
import { ProjectGoogleChatNotificationsController } from './project-google-chat-notifications.controller';
import { TestRunArtifact } from '../test-execution/domain/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../test-execution/domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-execution/domain/test-run-configured-test-case.entity';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../test-execution/domain/test-run-ingest.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { TestRunNotificationConfig } from '../test-execution/domain/test-run-notification-config.entity';
import { TestRunNotificationService } from './test-run-notification.service';
import { TestRunSnapshot } from '../test-execution/domain/test-run-snapshot.entity';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunsController } from './test-runs.controller';
import { TestRunsService } from './test-runs.service';

import { GithubDispatchSchedules } from '../test-execution/domain/github-dispatch-schedules';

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
      TestRunReportSource,
      TestRunReportGeneration,
      TestRunReportAttachment,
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
  ],
  controllers: [TestRunsController, ProjectGoogleChatNotificationsController],
  providers: [
    GithubDispatchSchedules,
    TestRunsService,
    TestRunReader,
    TestRunReportLifecycle,
    JiraCommentRenderer,
    GithubTestRunDispatchExecutor,
    HungBuildCleanupExecutor,
    HungBuildCleanupScheduleBootstrapService,
    ProjectGoogleChatNotificationService,
    TestRunNotificationService,
    GoogleChatNotificationService,
  ],
  exports: [TestRunsService, TestRunReader, TestRunReportLifecycle, GithubDispatchSchedules],
})
export class TestRunsModule {}
