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
import { GoogleChatNotificationService } from './google-chat-notification.service';
import { HungBuildCleanupScheduleBootstrapService } from './hung-build-cleanup-schedule-bootstrap.service';
import { HungBuildCleanupExecutor } from './hung-build-cleanup.executor';
import { ProjectGoogleChatNotificationSettings } from '../test-execution/domain/project-google-chat-notification-settings.entity';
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

import { GithubDispatchSchedules } from '../test-execution/domain/github-dispatch-schedules';

import { ProjectGoogleChatNotifications } from '../test-execution/domain/project-google-chat-notifications';

import { IngestResultParsers } from '../test-execution/domain/ingest-result-parsers';

import { ManualExecutionState } from '../test-execution/domain/manual-execution-state';

import { ExecutionPlanning } from '../test-execution/domain/execution-planning';

import { GithubBuilds } from '../test-execution/domain/github-builds';

import { GithubDispatchPlanner } from '../test-execution/domain/github-dispatch-planner';

import { AutomatedIngest } from '../test-execution/domain/automated-ingest';

import { ExecutionStarter } from '../test-execution/domain/execution-starter';

import { GithubResultsIngestion } from '../test-execution/domain/github-results-ingestion';

import { TestRunRemoval } from '../test-execution/domain/test-run-removal';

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
  providers: [
    TestRunRemoval,
    GithubResultsIngestion,
    ExecutionStarter,
    AutomatedIngest,
    GithubDispatchPlanner,
    GithubBuilds,
    ExecutionPlanning,
    ManualExecutionState,
    IngestResultParsers,
    ProjectGoogleChatNotifications,
    GithubDispatchSchedules,
    TestRunReader,
    TestRunReportLifecycle,
    JiraCommentRenderer,
    HungBuildCleanupExecutor,
    HungBuildCleanupScheduleBootstrapService,
    TestRunNotificationService,
    GoogleChatNotificationService,
  ],
  exports: [TestRunReader, TestRunReportLifecycle, GithubDispatchSchedules, ProjectGoogleChatNotifications, GoogleChatNotificationService, IngestResultParsers, ManualExecutionState, ExecutionPlanning, GithubBuilds, GithubDispatchPlanner, AutomatedIngest, ExecutionStarter, GithubResultsIngestion, TestRunRemoval],
})
export class TestRunsModule {}
