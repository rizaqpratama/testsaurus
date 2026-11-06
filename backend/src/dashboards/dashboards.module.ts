import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { TestExecutionModule } from '../test-execution/test-execution.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { ErrorRateMetric } from './metrics/error-rate.metric';
import { FailureTrendsMetric } from './metrics/failure-trends.metric';
import { FailureTrendsService } from './metrics/failure-trends.service';
import { TestCaseFilterPieMetric } from './metrics/test-case-filter-pie.metric';
import { TestCaseHealthMetric } from './metrics/test-case-health.metric';
import { TestCaseHealthService } from './metrics/test-case-health.service';
import { TestCoverageMetric } from './metrics/test-coverage.metric';
import { WidgetRegistry } from './widget.registry';
@Module({
  imports: [IdentityModule, TestExecutionModule, TestManagementModule],
  controllers: [DashboardsController],
  providers: [ErrorRateMetric, TestCoverageMetric, TestCaseHealthMetric, TestCaseFilterPieMetric, TestCaseHealthService, FailureTrendsMetric, FailureTrendsService, DashboardsService, DashboardAccessPolicy, WidgetRegistry],
  exports: [WidgetRegistry, DashboardAccessPolicy],
})
export class DashboardsModule {}
