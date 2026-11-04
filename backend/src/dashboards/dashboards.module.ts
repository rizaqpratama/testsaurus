import { AutomationReportingModule } from '../automation-reporting/automation-reporting.module';
import { ErrorRateMetric } from './metrics/error-rate.metric';
import { TestCoverageMetric } from './metrics/test-coverage.metric';
import { TestCaseHealthMetric } from './metrics/test-case-health.metric';
import { TestCaseFilterPieMetric } from './metrics/test-case-filter-pie.metric';
import { TestCaseHealthService } from './metrics/test-case-health.service';
import { FailureTrendsMetric } from './metrics/failure-trends.metric';
import { FailureTrendsService } from './metrics/failure-trends.service';
import { CoverageReportingModule } from '../coverage-reporting/coverage-reporting.module';
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { WidgetRegistry } from './widget.registry';
@Module({
  imports: [IdentityModule, AutomationReportingModule, CoverageReportingModule],
  controllers: [DashboardsController],
  providers: [ErrorRateMetric, TestCoverageMetric, TestCaseHealthMetric, TestCaseFilterPieMetric, TestCaseHealthService, FailureTrendsMetric, FailureTrendsService, DashboardsService, DashboardAccessPolicy, WidgetRegistry],
  exports: [WidgetRegistry, DashboardAccessPolicy],
})
export class DashboardsModule {}
