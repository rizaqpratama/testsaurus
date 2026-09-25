import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { AutomationDashboardService } from './automation-dashboard.service';
import { AutomationReportingController } from './automation-reporting.controller';
import { AutomationReportingExecutor } from './automation-reporting.executor';
import { AutomationReportingScheduleBootstrapService } from './automation-reporting-schedule-bootstrap.service';
import { AutomationReportingService } from './automation-reporting.service';
import { ProjectAutomationFailureRateSnapshot } from './project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from './project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from './project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from './project-dashboard-automation-test-run.entity';

@Module({
  imports: [TypeOrmModule.forFeature([ProjectDashboardAutomationTestRun, ProjectAutomationReportingSettings, ProjectAutomationFailureRateSnapshot, ProjectAutomationFailureRateSnapshotSource, TestRun, TestRunExecution, TestRunItem, TestCase, TestSuite]), AuditLogModule, SchedulerModule],
  controllers: [AutomationReportingController],
  providers: [AutomationReportingService, AutomationDashboardService, AutomationReportingExecutor, AutomationReportingScheduleBootstrapService],
  exports: [AutomationReportingService, AutomationDashboardService],
})
export class AutomationReportingModule {}
