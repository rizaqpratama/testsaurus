import { AutomationReportingModule } from '../automation-reporting/automation-reporting.module';
import { ErrorRateMetric } from './metrics/error-rate.metric';
import { TestCoverageMetric } from './metrics/test-coverage.metric';
import { CoverageReportingModule } from '../coverage-reporting/coverage-reporting.module';
import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';
import { DashboardAccessPolicy } from './dashboard-access.policy';
import { WidgetRegistry } from './widget.registry';
@Module({
  imports: [UsersModule, AutomationReportingModule, CoverageReportingModule],
  controllers: [DashboardsController],
  providers: [ErrorRateMetric, TestCoverageMetric, DashboardsService, DashboardAccessPolicy, WidgetRegistry],
  exports: [WidgetRegistry, DashboardAccessPolicy],
})
export class DashboardsModule {}
