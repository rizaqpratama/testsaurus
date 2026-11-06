import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { IdentityModule } from '../identity/identity.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunsModule } from '../test-runs/test-runs.module';
import { IsValidRegexConstraint } from './domain/is-valid-regex.validator';
import { TestRunArchivalPolicies } from './domain/test-run-archival-policies';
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
import { ExecutionAutomationHealthFacade } from './public/execution-automation-health.facade';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');

@Module({
  imports: [IdentityModule, TestManagementModule, SchedulerModule, TestRunsModule, AuditLogModule,
    TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunExecution, TestRunArchivalPolicyEntity, ScheduleExecution,
      ProjectDashboardAutomationTestRun, ProjectAutomationReportingSettings, ProjectAutomationFailureRateSnapshot, ProjectAutomationFailureRateSnapshotSource])],
  controllers: [
    ListTestRunArchivalPoliciesController, CreateTestRunArchivalPolicyController, UpdateTestRunArchivalPolicyController,
    DeleteTestRunArchivalPolicyController, TriggerTestRunArchivalPolicyController, ListTestRunArchivalExecutionsController,
    ListProjectBuildExclusionsController, ListTestRunBuildExclusionsController, UpdateBuildExclusionController,
    ListDashboardAutomationTestRunsController, ReplaceDashboardAutomationTestRunsController, UpdateDashboardAutomationTestRunsController,
    GetAutomationFailureRateController, GetAutomationFailureRateHistoryController,
    ListAutomationFailureRateRunsController, ListAutomationFailureRateContributorsController,
  ],
  providers: [
    AutomationBuildExclusions, AutomationFailureRateQuality, DashboardAutomationSelections, AutomationErrorRateFacade,
    ListProjectBuildExclusionsUseCase, ListTestRunBuildExclusionsUseCase, UpdateBuildExclusionUseCase,
    ListDashboardAutomationTestRunsUseCase, ReplaceDashboardAutomationTestRunsUseCase, UpdateDashboardAutomationTestRunsUseCase,
    GetAutomationFailureRateUseCase, GetAutomationFailureRateHistoryUseCase,
    ListAutomationFailureRateRunsUseCase, ListAutomationFailureRateContributorsUseCase,
    CalculateAutomationFailureRatesUseCase, CalculateAutomationFailureRatesExecutor, AutomationReportingScheduleBootstrapService,
    TestRunArchivalPolicies, IsValidRegexConstraint, TestRunArchivalExecutor, RunTestRunArchivalUseCase,
    ListTestRunArchivalPoliciesUseCase, CreateTestRunArchivalPolicyUseCase, UpdateTestRunArchivalPolicyUseCase,
    DeleteTestRunArchivalPolicyUseCase, TriggerTestRunArchivalPolicyUseCase, ListTestRunArchivalExecutionsUseCase,
    ExecutionAutomationHealthFacade, ListGithubAutomationProjectsUseCase, GetLatestAutomationActivityUseCase, ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    {
      provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }], exports: [ExecutionAutomationHealthFacade, AutomationErrorRateFacade]
})
export class TestExecutionModule {}
