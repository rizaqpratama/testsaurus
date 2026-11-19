import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { AutomationHealthEvidenceRegistry } from '../test-management/public/automation-health-evidence.registry';
import { ProjectBackupParticipants } from '../test-management/public/project-backup-participants';
import { TestCaseTrashParticipants } from '../test-management/public/test-case-trash-participants';
import { TestCaseTrashRemoval } from './domain/test-case-trash-removal.entity';
import { TrashScope } from './domain/trash-scope';
import { ListPendingTrashScopeController } from './features/list-pending-trash-scope/list-pending-trash-scope.controller';
import { ListPendingTrashScopeUseCase } from './features/list-pending-trash-scope/list-pending-trash-scope.use-case';
import { ResolveTrashScopeController } from './features/resolve-trash-scope/resolve-trash-scope.controller';
import { ResolveTrashScopeUseCase } from './features/resolve-trash-scope/resolve-trash-scope.use-case';
import { ExecutionTrashParticipant } from './public/execution-trash.participant';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';
import { DashboardAccessPolicy } from './domain/dashboards/dashboard-access.policy';
import { Dashboard, DashboardPreference } from './domain/dashboards/dashboard.entity';
import { DashboardRecords } from './domain/dashboards/dashboard-records';
import { ErrorRateMetric } from './domain/dashboards/metrics/error-rate.metric';
import { FailureTrendsMetric } from './domain/dashboards/metrics/failure-trends.metric';
import { FailureTrendsService } from './domain/dashboards/metrics/failure-trends.service';
import { TestCaseFilterPieMetric } from './domain/dashboards/metrics/test-case-filter-pie.metric';
import { TestCaseHealthMetric } from './domain/dashboards/metrics/test-case-health.metric';
import { TestCaseHealthService } from './domain/dashboards/metrics/test-case-health.service';
import { TestCoverageMetric } from './domain/dashboards/metrics/test-coverage.metric';
import { WidgetRegistry } from './domain/dashboards/widget.registry';
import { CreateDashboardController } from './features/create-dashboard/create-dashboard.controller';
import { CreateDashboardUseCase } from './features/create-dashboard/create-dashboard.use-case';
import { DeleteDashboardController } from './features/delete-dashboard/delete-dashboard.controller';
import { DeleteDashboardUseCase } from './features/delete-dashboard/delete-dashboard.use-case';
import { GetDashboardWidgetDataController } from './features/get-dashboard-widget-data/get-dashboard-widget-data.controller';
import { GetDashboardWidgetDataUseCase } from './features/get-dashboard-widget-data/get-dashboard-widget-data.use-case';
import { GetDashboardController } from './features/get-dashboard/get-dashboard.controller';
import { GetDashboardUseCase } from './features/get-dashboard/get-dashboard.use-case';
import { ListDashboardWidgetCatalogController } from './features/list-dashboard-widget-catalog/list-dashboard-widget-catalog.controller';
import { ListDashboardWidgetCatalogUseCase } from './features/list-dashboard-widget-catalog/list-dashboard-widget-catalog.use-case';
import { ListDashboardsController } from './features/list-dashboards/list-dashboards.controller';
import { ListDashboardsUseCase } from './features/list-dashboards/list-dashboards.use-case';
import { ListFailureTrendContributorsController } from './features/list-failure-trend-contributors/list-failure-trend-contributors.controller';
import { ListFailureTrendContributorsUseCase } from './features/list-failure-trend-contributors/list-failure-trend-contributors.use-case';
import { ListFailureTrendRankingController } from './features/list-failure-trend-ranking/list-failure-trend-ranking.controller';
import { ListFailureTrendRankingUseCase } from './features/list-failure-trend-ranking/list-failure-trend-ranking.use-case';
import { ListTestCaseHealthScenariosController } from './features/list-test-case-health-scenarios/list-test-case-health-scenarios.controller';
import { ListTestCaseHealthScenariosUseCase } from './features/list-test-case-health-scenarios/list-test-case-health-scenarios.use-case';
import { ResetDashboardController } from './features/reset-dashboard/reset-dashboard.controller';
import { ResetDashboardUseCase } from './features/reset-dashboard/reset-dashboard.use-case';
import { SaveDashboardController } from './features/save-dashboard/save-dashboard.controller';
import { SaveDashboardUseCase } from './features/save-dashboard/save-dashboard.use-case';
import { SelectDashboardController } from './features/select-dashboard/select-dashboard.controller';
import { SelectDashboardUseCase } from './features/select-dashboard/select-dashboard.use-case';
import { ReviewCases } from './domain/review/review-cases';
import { ReviewPromotion } from './domain/review/review-promotion';
import { ListReviewAnomalyCaseRunsController } from './features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.controller';
import { ListReviewAnomalyCaseRunsUseCase } from './features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.use-case';
import { ListReviewAnomalyCasesController } from './features/list-review-anomaly-cases/list-review-anomaly-cases.controller';
import { ListReviewAnomalyCasesUseCase } from './features/list-review-anomaly-cases/list-review-anomaly-cases.use-case';
import { ListTestRunInvalidGherkinCasesController } from './features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.controller';
import { ListTestRunInvalidGherkinCasesUseCase } from './features/list-test-run-invalid-gherkin-cases/list-test-run-invalid-gherkin-cases.use-case';
import { ListTestRunReviewCasesController } from './features/list-test-run-review-cases/list-test-run-review-cases.controller';
import { ListTestRunReviewCasesUseCase } from './features/list-test-run-review-cases/list-test-run-review-cases.use-case';
import { PromoteStaleReviewCasesController } from './features/promote-stale-review-cases/promote-stale-review-cases.controller';
import { PromoteStaleReviewCasesUseCase } from './features/promote-stale-review-cases/promote-stale-review-cases.use-case';
import { PromoteTestRunReviewCasesController } from './features/promote-test-run-review-cases/promote-test-run-review-cases.controller';
import { PromoteTestRunReviewCasesUseCase } from './features/promote-test-run-review-cases/promote-test-run-review-cases.use-case';
import { ExecutionDashboardBackupFacade } from './public/execution-dashboard-backup.facade';
import { ExecutionProjectBackupFacade } from './public/execution-project-backup.facade';
import { TestManagementModule } from '../test-management/test-management.module';
import { IsValidRegexConstraint } from './domain/is-valid-regex.validator';
import { TestRunArchivalPolicies } from './domain/test-run-archival-policies';
import { GithubDispatchSchedulePayloadPolicy } from './domain/github-dispatch-schedule-payload.policy';
import { HungBuildCleanupSchedulePayloadPolicy } from './domain/hung-build-cleanup-schedule-payload.policy';
import { GithubBuildReconcileSchedulePayloadPolicy } from './domain/github-build-reconcile-schedule-payload.policy';
import { TestRunArchivalPolicyEntity } from './domain/test-run-archival-policy.entity';
import { TestRunExecution } from './domain/test-run-execution.entity';
import { TestRunItem } from './domain/test-run-item.entity';
import { TestRun } from './domain/test-run.entity';
import { CreateTestRunArchivalPolicyController } from './features/create-test-run-archival-policy/create-test-run-archival-policy.controller';
import { CreateTestRunArchivalPolicyUseCase } from './features/create-test-run-archival-policy/create-test-run-archival-policy.use-case';
import { DeleteTestRunArchivalPolicyController } from './features/delete-test-run-archival-policy/delete-test-run-archival-policy.controller';
import { DeleteTestRunArchivalPolicyUseCase } from './features/delete-test-run-archival-policy/delete-test-run-archival-policy.use-case';
import { GetLatestAutomationActivityUseCase } from './features/get-latest-automation-activity/get-latest-automation-activity.use-case';
import { ListGithubAutomationProjectsUseCase } from './features/list-github-automation-projects/list-github-automation-projects.use-case';
import { ListTestRunArchivalExecutionsController } from './features/list-test-run-archival-executions/list-test-run-archival-executions.controller';
import { ListTestRunArchivalExecutionsUseCase } from './features/list-test-run-archival-executions/list-test-run-archival-executions.use-case';
import { ListTestRunArchivalPoliciesController } from './features/list-test-run-archival-policies/list-test-run-archival-policies.controller';
import { ListTestRunArchivalPoliciesUseCase } from './features/list-test-run-archival-policies/list-test-run-archival-policies.use-case';
import { TestRunArchivalExecutor } from './features/run-test-run-archival/run-test-run-archival.executor';
import { RunTestRunArchivalUseCase } from './features/run-test-run-archival/run-test-run-archival.use-case';
import { TriggerTestRunArchivalPolicyController } from './features/trigger-test-run-archival-policy/trigger-test-run-archival-policy.controller';
import { TriggerTestRunArchivalPolicyUseCase } from './features/trigger-test-run-archival-policy/trigger-test-run-archival-policy.use-case';
import { UpdateTestRunArchivalPolicyController } from './features/update-test-run-archival-policy/update-test-run-archival-policy.controller';
import { UpdateTestRunArchivalPolicyUseCase } from './features/update-test-run-archival-policy/update-test-run-archival-policy.use-case';
import { AutomationReportingScheduleBootstrapService } from './adapters/automation-reporting-schedule-bootstrap.service';
import { AutomationBuildExclusions } from './domain/automation-build-exclusions';
import { AutomationFailureRateQuality } from './domain/automation-failure-rate-quality';
import { DashboardAutomationSelections } from './domain/dashboard-automation-selections';
import { ProjectAutomationFailureRateSnapshot } from './domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from './domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from './domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from './domain/project-dashboard-automation-test-run.entity';
import { CalculateAutomationFailureRatesExecutor } from './features/calculate-automation-failure-rates/calculate-automation-failure-rates.executor';
import { CalculateAutomationFailureRatesUseCase } from './features/calculate-automation-failure-rates/calculate-automation-failure-rates.use-case';
import { GetAutomationFailureRateController } from './features/get-automation-failure-rate/get-automation-failure-rate.controller';
import { GetAutomationFailureRateUseCase } from './features/get-automation-failure-rate/get-automation-failure-rate.use-case';
import { GetAutomationFailureRateHistoryController } from './features/get-automation-failure-rate-history/get-automation-failure-rate-history.controller';
import { GetAutomationFailureRateHistoryUseCase } from './features/get-automation-failure-rate-history/get-automation-failure-rate-history.use-case';
import { ListAutomationFailureRateContributorsController } from './features/list-automation-failure-rate-contributors/list-automation-failure-rate-contributors.controller';
import { ListAutomationFailureRateContributorsUseCase } from './features/list-automation-failure-rate-contributors/list-automation-failure-rate-contributors.use-case';
import { ListAutomationFailureRateRunsController } from './features/list-automation-failure-rate-runs/list-automation-failure-rate-runs.controller';
import { ListAutomationFailureRateRunsUseCase } from './features/list-automation-failure-rate-runs/list-automation-failure-rate-runs.use-case';
import { ListDashboardAutomationTestRunsController } from './features/list-dashboard-automation-test-runs/list-dashboard-automation-test-runs.controller';
import { ListDashboardAutomationTestRunsUseCase } from './features/list-dashboard-automation-test-runs/list-dashboard-automation-test-runs.use-case';
import { ListProjectBuildExclusionsController } from './features/list-project-build-exclusions/list-project-build-exclusions.controller';
import { ListProjectBuildExclusionsUseCase } from './features/list-project-build-exclusions/list-project-build-exclusions.use-case';
import { ListTestRunBuildExclusionsController } from './features/list-test-run-build-exclusions/list-test-run-build-exclusions.controller';
import { ListTestRunBuildExclusionsUseCase } from './features/list-test-run-build-exclusions/list-test-run-build-exclusions.use-case';
import { ReplaceDashboardAutomationTestRunsController } from './features/replace-dashboard-automation-test-runs/replace-dashboard-automation-test-runs.controller';
import { ReplaceDashboardAutomationTestRunsUseCase } from './features/replace-dashboard-automation-test-runs/replace-dashboard-automation-test-runs.use-case';
import { UpdateBuildExclusionController } from './features/update-build-exclusion/update-build-exclusion.controller';
import { UpdateBuildExclusionUseCase } from './features/update-build-exclusion/update-build-exclusion.use-case';
import { UpdateDashboardAutomationTestRunsController } from './features/update-dashboard-automation-test-runs/update-dashboard-automation-test-runs.controller';
import { UpdateDashboardAutomationTestRunsUseCase } from './features/update-dashboard-automation-test-runs/update-dashboard-automation-test-runs.use-case';
import { AutomationErrorRateFacade } from './public/automation-error-rate.facade';
import { DownloadTestRunReportAttachmentController } from './features/download-test-run-report-attachment/download-test-run-report-attachment.controller';
import { DownloadTestRunReportAttachmentUseCase } from './features/download-test-run-report-attachment/download-test-run-report-attachment.use-case';
import { GetTestRunReportCategoriesController } from './features/get-test-run-report-categories/get-test-run-report-categories.controller';
import { GetTestRunReportCategoriesUseCase } from './features/get-test-run-report-categories/get-test-run-report-categories.use-case';
import { GetTestRunReportOverviewController } from './features/get-test-run-report-overview/get-test-run-report-overview.controller';
import { GetTestRunReportOverviewUseCase } from './features/get-test-run-report-overview/get-test-run-report-overview.use-case';
import { GetTestRunReportScenarioController } from './features/get-test-run-report-scenario/get-test-run-report-scenario.controller';
import { GetTestRunReportScenarioUseCase } from './features/get-test-run-report-scenario/get-test-run-report-scenario.use-case';
import { GetTestRunReportStatusController } from './features/get-test-run-report-status/get-test-run-report-status.controller';
import { GetTestRunReportStatusUseCase } from './features/get-test-run-report-status/get-test-run-report-status.use-case';
import { GetTestRunReportTimelineController } from './features/get-test-run-report-timeline/get-test-run-report-timeline.controller';
import { GetTestRunReportTimelineUseCase } from './features/get-test-run-report-timeline/get-test-run-report-timeline.use-case';
import { ListTestRunReportTreeController } from './features/list-test-run-report-tree/list-test-run-report-tree.controller';
import { ListTestRunReportTreeUseCase } from './features/list-test-run-report-tree/list-test-run-report-tree.use-case';
import { RegenerateTestRunReportController } from './features/regenerate-test-run-report/regenerate-test-run-report.controller';
import { RegenerateTestRunReportUseCase } from './features/regenerate-test-run-report/regenerate-test-run-report.use-case';
import { ProcessTestRunReportGenerationUseCase } from './features/process-test-run-report-generation/process-test-run-report-generation.use-case';
import { ProcessTestRunReportGenerationWorker } from './features/process-test-run-report-generation/process-test-run-report-generation.worker';
import { TestRunReportAttachment } from './domain/test-run-report-attachment.entity';
import { TestRunReportGeneration } from './domain/test-run-report-generation.entity';
import { TestRunReportScenario } from './domain/test-run-report-scenario.entity';
import { TestRunReportSource } from './domain/test-run-report-source.entity';
import { TestRunIngest } from './domain/test-run-ingest.entity';
import { StorageModule } from '../platform/public/storage.module';
import { GetTestRunController } from './features/get-test-run/get-test-run.controller';
import { GetTestRunUseCase } from './features/get-test-run/get-test-run.use-case';
import { ListTestRunsByProjectController } from './features/list-test-runs-by-project/list-test-runs-by-project.controller';
import { ListTestRunsByTestCaseController } from './features/list-test-runs-by-test-case/list-test-runs-by-test-case.controller';
import { GetTestRunCaseListController } from './features/get-test-run-case-list/get-test-run-case-list.controller';
import { ListTestRunAutomationBranchesController } from './features/list-test-run-automation-branches/list-test-run-automation-branches.controller';
import { UploadTestRunArtifactController } from './features/upload-test-run-artifact/upload-test-run-artifact.controller';
import { PostTestRunItemJiraCommentController } from './features/post-test-run-item-jira-comment/post-test-run-item-jira-comment.controller';
import { DeleteTestRunArtifactController } from './features/delete-test-run-artifact/delete-test-run-artifact.controller';
import { BackfillSnapshotStepsListController } from './features/backfill-snapshot-steps-list/backfill-snapshot-steps-list.controller';
import { ServeTestRunArtifactController } from './features/serve-test-run-artifact/serve-test-run-artifact.controller';
import { ListTestRunsByProjectUseCase } from './features/list-test-runs-by-project/list-test-runs-by-project.use-case';
import { ListTestRunsByTestCaseUseCase } from './features/list-test-runs-by-test-case/list-test-runs-by-test-case.use-case';
import { GetTestRunCaseListUseCase } from './features/get-test-run-case-list/get-test-run-case-list.use-case';
import { ListTestRunAutomationBranchesUseCase } from './features/list-test-run-automation-branches/list-test-run-automation-branches.use-case';
import { UploadTestRunArtifactUseCase } from './features/upload-test-run-artifact/upload-test-run-artifact.use-case';
import { PostTestRunItemJiraCommentUseCase } from './features/post-test-run-item-jira-comment/post-test-run-item-jira-comment.use-case';
import { DeleteTestRunArtifactUseCase } from './features/delete-test-run-artifact/delete-test-run-artifact.use-case';
import { BackfillSnapshotStepsListUseCase } from './features/backfill-snapshot-steps-list/backfill-snapshot-steps-list.use-case';
import { ServeTestRunArtifactUseCase } from './features/serve-test-run-artifact/serve-test-run-artifact.use-case';
import { TestRunArtifact } from './domain/test-run-artifact.entity';
import { JiraIssueTrackerAdapter } from './adapters/issue-tracker/jira-issue-tracker.adapter';
import { JiraCommentRenderer } from './adapters/issue-tracker/jira-comment-renderer';
import { ISSUE_TRACKER } from './domain/issue-tracker';
import { JiraCommentClient } from './adapters/issue-tracker/jira-comment.client';
import { GetGithubDispatchScheduleController } from './features/get-github-dispatch-schedule/get-github-dispatch-schedule.controller';
import { UpsertGithubDispatchScheduleController } from './features/upsert-github-dispatch-schedule/upsert-github-dispatch-schedule.controller';
import { UpdateGithubDispatchScheduleController } from './features/update-github-dispatch-schedule/update-github-dispatch-schedule.controller';
import { DeleteGithubDispatchScheduleController } from './features/delete-github-dispatch-schedule/delete-github-dispatch-schedule.controller';
import { TriggerGithubDispatchScheduleController } from './features/trigger-github-dispatch-schedule/trigger-github-dispatch-schedule.controller';
import { ListGithubDispatchScheduleExecutionsController } from './features/list-github-dispatch-schedule-executions/list-github-dispatch-schedule-executions.controller';
import { GetGithubDispatchScheduleUseCase } from './features/get-github-dispatch-schedule/get-github-dispatch-schedule.use-case';
import { UpsertGithubDispatchScheduleUseCase } from './features/upsert-github-dispatch-schedule/upsert-github-dispatch-schedule.use-case';
import { UpdateGithubDispatchScheduleUseCase } from './features/update-github-dispatch-schedule/update-github-dispatch-schedule.use-case';
import { DeleteGithubDispatchScheduleUseCase } from './features/delete-github-dispatch-schedule/delete-github-dispatch-schedule.use-case';
import { TriggerGithubDispatchScheduleUseCase } from './features/trigger-github-dispatch-schedule/trigger-github-dispatch-schedule.use-case';
import { ListGithubDispatchScheduleExecutionsUseCase } from './features/list-github-dispatch-schedule-executions/list-github-dispatch-schedule-executions.use-case';
import { GetProjectGoogleChatNotificationsController } from './features/get-project-google-chat-notifications/get-project-google-chat-notifications.controller';
import { UpsertProjectGoogleChatWebhookController } from './features/upsert-project-google-chat-webhook/upsert-project-google-chat-webhook.controller';
import { ReplaceProjectGoogleChatTestRunsController } from './features/replace-project-google-chat-test-runs/replace-project-google-chat-test-runs.controller';
import { ClearProjectGoogleChatWebhookController } from './features/clear-project-google-chat-webhook/clear-project-google-chat-webhook.controller';
import { SendProjectGoogleChatTestMessageController } from './features/send-project-google-chat-test-message/send-project-google-chat-test-message.controller';
import { GetProjectGoogleChatNotificationsUseCase } from './features/get-project-google-chat-notifications/get-project-google-chat-notifications.use-case';
import { UpsertProjectGoogleChatWebhookUseCase } from './features/upsert-project-google-chat-webhook/upsert-project-google-chat-webhook.use-case';
import { ReplaceProjectGoogleChatTestRunsUseCase } from './features/replace-project-google-chat-test-runs/replace-project-google-chat-test-runs.use-case';
import { ClearProjectGoogleChatWebhookUseCase } from './features/clear-project-google-chat-webhook/clear-project-google-chat-webhook.use-case';
import { SendProjectGoogleChatTestMessageUseCase } from './features/send-project-google-chat-test-message/send-project-google-chat-test-message.use-case';
import { ProjectGoogleChatNotificationSettings } from './domain/project-google-chat-notification-settings.entity';
import { GetTestRunAutomationConfigurationController } from './features/get-test-run-automation-configuration/get-test-run-automation-configuration.controller';
import { GetTestRunAutomationConfigurationUseCase } from './features/get-test-run-automation-configuration/get-test-run-automation-configuration.use-case';
import { SyncGithubBuildController } from './features/sync-github-build/sync-github-build.controller';
import { SyncGithubBuildUseCase } from './features/sync-github-build/sync-github-build.use-case';
import { UpdateTestRunItemController } from './features/update-test-run-item/update-test-run-item.controller';
import { UpdateTestRunItemInRunController } from './features/update-test-run-item-in-run/update-test-run-item-in-run.controller';
import { UpdateTestRunItemByTcRefIdController } from './features/update-test-run-item-by-tc-ref-id/update-test-run-item-by-tc-ref-id.controller';
import { AddTestRunAutomationAssignmentsController } from './features/add-test-run-automation-assignments/add-test-run-automation-assignments.controller';
import { AddTestRunAutomationAssignmentsUseCase } from './features/add-test-run-automation-assignments/add-test-run-automation-assignments.use-case';
import { ListTestRunCandidatesForTestCaseController } from './features/list-test-run-candidates-for-test-case/list-test-run-candidates-for-test-case.controller';
import { ListTestRunCandidatesForTestCaseUseCase } from './features/list-test-run-candidates-for-test-case/list-test-run-candidates-for-test-case.use-case';
import { ListTestRunCandidatesForTestCasesController } from './features/list-test-run-candidates-for-test-cases/list-test-run-candidates-for-test-cases.controller';
import { ListTestRunCandidatesForTestCasesUseCase } from './features/list-test-run-candidates-for-test-cases/list-test-run-candidates-for-test-cases.use-case';
import { AddTestRunItemsController } from './features/add-test-run-items/add-test-run-items.controller';
import { RemoveTestRunItemController } from './features/remove-test-run-item/remove-test-run-item.controller';
import { CreateTestRunController } from './features/create-test-run/create-test-run.controller';
import { UpdateTestRunController } from './features/update-test-run/update-test-run.controller';
import { RemoveTestRunController } from './features/remove-test-run/remove-test-run.controller';
import { SyncTestRunSnapshotsController } from './features/sync-test-run-snapshots/sync-test-run-snapshots.controller';
import { ListTestRunExecutionsController } from './features/list-test-run-executions/list-test-run-executions.controller';
import { GetTestRunExecutionController } from './features/get-test-run-execution/get-test-run-execution.controller';
import { AddOutlineExecutionItemController } from './features/add-outline-execution-item/add-outline-execution-item.controller';
import { RemoveOutlineExecutionItemController } from './features/remove-outline-execution-item/remove-outline-execution-item.controller';
import { UpdateTestRunAutomationConfigurationController } from './features/update-test-run-automation-configuration/update-test-run-automation-configuration.controller';
import { DispatchTestRunToGithubController } from './features/dispatch-test-run-to-github/dispatch-test-run-to-github.controller';
import { RerunGithubBuildController } from './features/rerun-github-build/rerun-github-build.controller';
import { StopGithubBuildController } from './features/stop-github-build/stop-github-build.controller';
import { UpdateTestRunItemUseCase } from './features/update-test-run-item/update-test-run-item.use-case';
import { UpdateTestRunItemInRunUseCase } from './features/update-test-run-item-in-run/update-test-run-item-in-run.use-case';
import { UpdateTestRunItemByTcRefIdUseCase } from './features/update-test-run-item-by-tc-ref-id/update-test-run-item-by-tc-ref-id.use-case';
import { AddTestRunItemsUseCase } from './features/add-test-run-items/add-test-run-items.use-case';
import { RemoveTestRunItemUseCase } from './features/remove-test-run-item/remove-test-run-item.use-case';
import { CreateTestRunUseCase } from './features/create-test-run/create-test-run.use-case';
import { UpdateTestRunUseCase } from './features/update-test-run/update-test-run.use-case';
import { RemoveTestRunUseCase } from './features/remove-test-run/remove-test-run.use-case';
import { SyncTestRunSnapshotsUseCase } from './features/sync-test-run-snapshots/sync-test-run-snapshots.use-case';
import { ListTestRunExecutionsUseCase } from './features/list-test-run-executions/list-test-run-executions.use-case';
import { GetTestRunExecutionUseCase } from './features/get-test-run-execution/get-test-run-execution.use-case';
import { AddOutlineExecutionItemUseCase } from './features/add-outline-execution-item/add-outline-execution-item.use-case';
import { RemoveOutlineExecutionItemUseCase } from './features/remove-outline-execution-item/remove-outline-execution-item.use-case';
import { UpdateTestRunAutomationConfigurationUseCase } from './features/update-test-run-automation-configuration/update-test-run-automation-configuration.use-case';
import { DispatchTestRunToGithubUseCase } from './features/dispatch-test-run-to-github/dispatch-test-run-to-github.use-case';
import { RerunGithubBuildUseCase } from './features/rerun-github-build/rerun-github-build.use-case';
import { StopGithubBuildUseCase } from './features/stop-github-build/stop-github-build.use-case';
import { TestRunAutomationConfig } from './domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './domain/test-run-configured-test-case.entity';
import { TestRunSnapshot } from './domain/test-run-snapshot.entity';
import { StartTestRunExecutionController } from './features/start-test-run-execution/start-test-run-execution.controller';
import { StartTestRunExecutionUseCase } from './features/start-test-run-execution/start-test-run-execution.use-case';
import { IngestGithubTestRunResultsController } from './features/ingest-github-test-run-results/ingest-github-test-run-results.controller';
import { IngestGithubTestRunResultsUseCase } from './features/ingest-github-test-run-results/ingest-github-test-run-results.use-case';
import { GithubTestRunDispatchExecutor } from './features/dispatch-test-run-to-github/dispatch-test-run-to-github.executor';
import { GithubService } from './adapters/github/github.service';
import { GithubWorkflowClient } from './domain/github-workflow.client';
import { ExecutionAutomationHealthFacade } from './public/execution-automation-health.facade';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';
import { TestRunReader } from './domain/test-run-reader';
import { TestRunReportLifecycle } from './domain/test-run-report-lifecycle';
import { RUN_NOTIFIER } from './domain/run-notifier';
import { GoogleChatNotificationService } from './adapters/notifications/google-chat-notification.service';
import { HungBuildCleanupScheduleBootstrapService } from './adapters/hung-build-cleanup-schedule-bootstrap.service';
import { HungBuildCleanupExecutor } from './features/cleanup-hung-github-builds/cleanup-hung-github-builds.executor';
import { GithubBuildReconcileScheduleBootstrapService } from './adapters/github-build-reconcile-schedule-bootstrap.service';
import { ReconcileFinishedGithubBuildsExecutor } from './features/reconcile-finished-github-builds/reconcile-finished-github-builds.executor';
import { TestRunNotificationConfig } from './domain/test-run-notification-config.entity';
import { TestRunNotificationService } from './domain/test-run-notification.service';
import { GithubDispatchSchedules } from './domain/github-dispatch-schedules';
import { ProjectGoogleChatNotifications } from './domain/project-google-chat-notifications';
import { IngestResultParsers } from './domain/ingest-result-parsers';
import { ManualExecutionState } from './domain/manual-execution-state';
import { ExecutionPlanning } from './domain/execution-planning';
import { GithubBuilds } from './domain/github-builds';
import { GithubDispatchPlanner } from './domain/github-dispatch-planner';
import { AutomatedIngest } from './domain/automated-ingest';
import { ExecutionStarter } from './domain/execution-starter';
import { GithubResultsIngestion } from './domain/github-results-ingestion';
import { TestRunRemoval } from './domain/test-run-removal';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');
const AUTOMATION_HEALTH_EXECUTION_REGISTRATION = Symbol('AutomationHealthExecutionRegistration');
const BACKUP_EXECUTION_REGISTRATION = Symbol('BackupExecutionRegistration');
const TRASH_EXECUTION_REGISTRATION = Symbol('TrashExecutionRegistration');

@Module({
  imports: [IdentityModule, TestManagementModule, StorageModule,
    TypeOrmModule.forFeature([
      Dashboard,
      DashboardPreference,
      TestRun,
      TestRunItem,
      TestRunExecution,
      TestRunIngest,
      TestRunArchivalPolicyEntity,
      TestRunReportSource,
      TestRunReportGeneration,
      TestRunReportScenario,
      TestRunReportAttachment,
      ProjectDashboardAutomationTestRun,
      ProjectAutomationReportingSettings,
      ProjectAutomationFailureRateSnapshot,
      ProjectAutomationFailureRateSnapshotSource,
      TestRunArtifact,
      ProjectGoogleChatNotificationSettings,
      TestRunAutomationConfig,
      TestRunConfiguredTestCase,
      TestCaseTrashRemoval,
      TestRunSnapshot,
      TestRunNotificationConfig,
    ])],
  controllers: [
    ListDashboardsController, CreateDashboardController, GetDashboardController, SaveDashboardController, DeleteDashboardController, ResetDashboardController,
    SelectDashboardController, ListDashboardWidgetCatalogController, GetDashboardWidgetDataController, ListTestCaseHealthScenariosController, ListFailureTrendRankingController, ListFailureTrendContributorsController,
    ListTestRunReviewCasesController, ListTestRunInvalidGherkinCasesController, PromoteTestRunReviewCasesController,
    ListReviewAnomalyCasesController, ListReviewAnomalyCaseRunsController, PromoteStaleReviewCasesController,
    IngestGithubTestRunResultsController,
    StartTestRunExecutionController,
    UpdateTestRunItemController, UpdateTestRunItemInRunController, UpdateTestRunItemByTcRefIdController, AddTestRunItemsController, RemoveTestRunItemController, CreateTestRunController, UpdateTestRunController, RemoveTestRunController, SyncTestRunSnapshotsController, ListTestRunExecutionsController, GetTestRunExecutionController, AddOutlineExecutionItemController, RemoveOutlineExecutionItemController, UpdateTestRunAutomationConfigurationController, AddTestRunAutomationAssignmentsController, ListTestRunCandidatesForTestCaseController, ListTestRunCandidatesForTestCasesController, DispatchTestRunToGithubController, RerunGithubBuildController, StopGithubBuildController,
    SyncGithubBuildController,
    GetTestRunAutomationConfigurationController,
    ListPendingTrashScopeController, ResolveTrashScopeController,
    GetProjectGoogleChatNotificationsController, UpsertProjectGoogleChatWebhookController, ReplaceProjectGoogleChatTestRunsController, ClearProjectGoogleChatWebhookController, SendProjectGoogleChatTestMessageController,
    GetGithubDispatchScheduleController, UpsertGithubDispatchScheduleController, UpdateGithubDispatchScheduleController, DeleteGithubDispatchScheduleController, TriggerGithubDispatchScheduleController, ListGithubDispatchScheduleExecutionsController,
    ListTestRunsByProjectController, ListTestRunsByTestCaseController, GetTestRunCaseListController, ListTestRunAutomationBranchesController, UploadTestRunArtifactController, PostTestRunItemJiraCommentController, DeleteTestRunArtifactController, BackfillSnapshotStepsListController, ServeTestRunArtifactController,
    GetTestRunController,
    ListTestRunArchivalPoliciesController, CreateTestRunArchivalPolicyController, UpdateTestRunArchivalPolicyController,
    DeleteTestRunArchivalPolicyController, TriggerTestRunArchivalPolicyController, ListTestRunArchivalExecutionsController,
    ListProjectBuildExclusionsController, ListTestRunBuildExclusionsController, UpdateBuildExclusionController,
    ListDashboardAutomationTestRunsController, ReplaceDashboardAutomationTestRunsController, UpdateDashboardAutomationTestRunsController,
    GetAutomationFailureRateController, GetAutomationFailureRateHistoryController,
    ListAutomationFailureRateRunsController, ListAutomationFailureRateContributorsController,
    DownloadTestRunReportAttachmentController, GetTestRunReportCategoriesController, GetTestRunReportOverviewController, GetTestRunReportScenarioController, GetTestRunReportStatusController, GetTestRunReportTimelineController, ListTestRunReportTreeController, RegenerateTestRunReportController,
  ],
  providers: [
    GithubService, { provide: GithubWorkflowClient, useExisting: GithubService },
    GithubDispatchSchedulePayloadPolicy, HungBuildCleanupSchedulePayloadPolicy, GithubBuildReconcileSchedulePayloadPolicy,
    ErrorRateMetric, TestCoverageMetric, TestCaseHealthMetric, TestCaseFilterPieMetric,
    TestCaseHealthService, FailureTrendsMetric, FailureTrendsService, DashboardRecords,
    ListDashboardsUseCase, CreateDashboardUseCase, GetDashboardUseCase, SaveDashboardUseCase, DeleteDashboardUseCase, ResetDashboardUseCase,
    SelectDashboardUseCase, ListDashboardWidgetCatalogUseCase, GetDashboardWidgetDataUseCase, ListTestCaseHealthScenariosUseCase, ListFailureTrendRankingUseCase, ListFailureTrendContributorsUseCase,
    ReviewCases, ReviewPromotion,
    ListTestRunReviewCasesUseCase, ListTestRunInvalidGherkinCasesUseCase, PromoteTestRunReviewCasesUseCase,
    ListReviewAnomalyCasesUseCase, ListReviewAnomalyCaseRunsUseCase, PromoteStaleReviewCasesUseCase,
    DashboardAccessPolicy, WidgetRegistry, ExecutionDashboardBackupFacade, ExecutionProjectBackupFacade,
    TestRunRemoval, GithubResultsIngestion, ExecutionStarter, AutomatedIngest, GithubDispatchPlanner, GithubBuilds, ExecutionPlanning, ManualExecutionState, IngestResultParsers, ProjectGoogleChatNotifications, GithubDispatchSchedules, TestRunReader, TestRunReportLifecycle, HungBuildCleanupExecutor, HungBuildCleanupScheduleBootstrapService, ReconcileFinishedGithubBuildsExecutor, GithubBuildReconcileScheduleBootstrapService, TestRunNotificationService, GoogleChatNotificationService, { provide: RUN_NOTIFIER, useExisting: GoogleChatNotificationService },
    GithubTestRunDispatchExecutor,
    IngestGithubTestRunResultsUseCase,
    StartTestRunExecutionUseCase,
    UpdateTestRunItemUseCase, UpdateTestRunItemInRunUseCase, UpdateTestRunItemByTcRefIdUseCase, AddTestRunItemsUseCase, RemoveTestRunItemUseCase, CreateTestRunUseCase, UpdateTestRunUseCase, RemoveTestRunUseCase, SyncTestRunSnapshotsUseCase, ListTestRunExecutionsUseCase, GetTestRunExecutionUseCase, AddOutlineExecutionItemUseCase, RemoveOutlineExecutionItemUseCase, UpdateTestRunAutomationConfigurationUseCase, AddTestRunAutomationAssignmentsUseCase, ListTestRunCandidatesForTestCaseUseCase, ListTestRunCandidatesForTestCasesUseCase, DispatchTestRunToGithubUseCase, RerunGithubBuildUseCase, StopGithubBuildUseCase,
    SyncGithubBuildUseCase,
    GetTestRunAutomationConfigurationUseCase,
    TrashScope, ExecutionTrashParticipant, ListPendingTrashScopeUseCase, ResolveTrashScopeUseCase,
    GetProjectGoogleChatNotificationsUseCase, UpsertProjectGoogleChatWebhookUseCase, ReplaceProjectGoogleChatTestRunsUseCase, ClearProjectGoogleChatWebhookUseCase, SendProjectGoogleChatTestMessageUseCase,
    GetGithubDispatchScheduleUseCase, UpsertGithubDispatchScheduleUseCase, UpdateGithubDispatchScheduleUseCase, DeleteGithubDispatchScheduleUseCase, TriggerGithubDispatchScheduleUseCase, ListGithubDispatchScheduleExecutionsUseCase,
    JiraCommentClient, JiraCommentRenderer, JiraIssueTrackerAdapter, { provide: ISSUE_TRACKER, useExisting: JiraIssueTrackerAdapter },
    ListTestRunsByProjectUseCase, ListTestRunsByTestCaseUseCase, GetTestRunCaseListUseCase, ListTestRunAutomationBranchesUseCase, UploadTestRunArtifactUseCase, PostTestRunItemJiraCommentUseCase, DeleteTestRunArtifactUseCase, BackfillSnapshotStepsListUseCase, ServeTestRunArtifactUseCase,
    GetTestRunUseCase,
    AutomationBuildExclusions, AutomationFailureRateQuality, DashboardAutomationSelections, AutomationErrorRateFacade,
    ListProjectBuildExclusionsUseCase, ListTestRunBuildExclusionsUseCase, UpdateBuildExclusionUseCase,
    ListDashboardAutomationTestRunsUseCase, ReplaceDashboardAutomationTestRunsUseCase, UpdateDashboardAutomationTestRunsUseCase,
    GetAutomationFailureRateUseCase, GetAutomationFailureRateHistoryUseCase,
    ListAutomationFailureRateRunsUseCase, ListAutomationFailureRateContributorsUseCase,
    CalculateAutomationFailureRatesUseCase, CalculateAutomationFailureRatesExecutor, AutomationReportingScheduleBootstrapService,
    DownloadTestRunReportAttachmentUseCase, GetTestRunReportCategoriesUseCase, GetTestRunReportOverviewUseCase, GetTestRunReportScenarioUseCase, GetTestRunReportStatusUseCase, GetTestRunReportTimelineUseCase, ListTestRunReportTreeUseCase, RegenerateTestRunReportUseCase,
    ProcessTestRunReportGenerationUseCase, ProcessTestRunReportGenerationWorker,
    TestRunArchivalPolicies, IsValidRegexConstraint, TestRunArchivalExecutor, RunTestRunArchivalUseCase,
    ListTestRunArchivalPoliciesUseCase, CreateTestRunArchivalPolicyUseCase, UpdateTestRunArchivalPolicyUseCase,
    DeleteTestRunArchivalPolicyUseCase, TriggerTestRunArchivalPolicyUseCase, ListTestRunArchivalExecutionsUseCase,
    ExecutionAutomationHealthFacade, ListGithubAutomationProjectsUseCase, GetLatestAutomationActivityUseCase, ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    {
      provide: AUTOMATION_HEALTH_EXECUTION_REGISTRATION,
      inject: [AutomationHealthEvidenceRegistry, ExecutionAutomationHealthFacade],
      useFactory: (registry: AutomationHealthEvidenceRegistry, execution: ExecutionAutomationHealthFacade) => {
        registry.registerExecution(execution); return true;
      },
    },
    {
      provide: TRASH_EXECUTION_REGISTRATION,
      inject: [TestCaseTrashParticipants, ExecutionTrashParticipant],
      useFactory: (registry: TestCaseTrashParticipants, execution: ExecutionTrashParticipant) => {
        registry.registerExecution(execution); return true;
      },
    },
    {
      provide: BACKUP_EXECUTION_REGISTRATION,
      inject: [ProjectBackupParticipants, ExecutionProjectBackupFacade],
      useFactory: (registry: ProjectBackupParticipants, execution: ExecutionProjectBackupFacade) => {
        registry.registerExecution(execution); return true;
      },
    },
    {
      provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }],
})
export class TestExecutionModule {}
