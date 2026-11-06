import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdentityModule } from '../identity/identity.module';
import { ProjectExecutionOverviewRegistry } from '../test-management/public/project-execution-overview.registry';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { GetLatestAutomationActivityUseCase } from './features/get-latest-automation-activity/get-latest-automation-activity.use-case';
import { ListGithubAutomationProjectsUseCase } from './features/list-github-automation-projects/list-github-automation-projects.use-case';
import { ExecutionAutomationHealthFacade } from './public/execution-automation-health.facade';

import { ExecutionProjectOwnershipAdapter } from './adapters/project-ownership.adapter';
import { GetProjectExecutionOverviewUseCase } from './features/get-project-execution-overview/get-project-execution-overview.use-case';
import { DashboardsController } from './features/manage-dashboards/manage-dashboards.controller';
import { DashboardAccessPolicy } from './dashboards/dashboard-access.policy';
import { DashboardsService } from './dashboards/dashboards.service';
import { ErrorRateMetric } from './dashboards/metrics/error-rate.metric';
import { FailureTrendsMetric } from './dashboards/metrics/failure-trends.metric';
import { FailureTrendsService } from './dashboards/metrics/failure-trends.service';
import { TestCaseFilterPieMetric } from './dashboards/metrics/test-case-filter-pie.metric';
import { TestCaseHealthMetric } from './dashboards/metrics/test-case-health.metric';
import { TestCaseHealthService } from './dashboards/metrics/test-case-health.service';
import { TestCoverageMetric } from './dashboards/metrics/test-coverage.metric';
import { WidgetRegistry } from './dashboards/widget.registry';
import { AutomationReportingModule } from '../automation-reporting/automation-reporting.module';
import { ExecutionDashboardBackupFacade } from './public/execution-dashboard-backup.facade';

const PROJECT_OVERVIEW_REGISTRATION = Symbol('ProjectOverviewRegistration');

@Module({
  imports: [IdentityModule, TestManagementModule, AutomationReportingModule, TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunExecution])],
  controllers: [DashboardsController],
  providers: [ExecutionAutomationHealthFacade, ListGithubAutomationProjectsUseCase, GetLatestAutomationActivityUseCase, ExecutionProjectOwnershipAdapter, GetProjectExecutionOverviewUseCase,
    ErrorRateMetric, TestCoverageMetric, TestCaseHealthMetric, TestCaseFilterPieMetric, TestCaseHealthService, FailureTrendsMetric, FailureTrendsService, DashboardsService, DashboardAccessPolicy, WidgetRegistry, ExecutionDashboardBackupFacade,
    {
      provide: PROJECT_OVERVIEW_REGISTRATION,
      inject: [ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase],
      useFactory: (registry: ProjectExecutionOverviewRegistry, query: GetProjectExecutionOverviewUseCase) => ({
        onModuleInit: () => registry.register((projectId) => query.execute({ projectId })),
      }),
    }], exports: [ExecutionAutomationHealthFacade, ExecutionDashboardBackupFacade]
})
export class TestExecutionModule {}
