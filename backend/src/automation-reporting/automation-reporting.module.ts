import { BuildExclusionsService } from './build-exclusions.service';
import { AutomationReportingReader } from './automation-reporting-reader.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationReportingController } from './automation-reporting.controller';
import { AutomationReportingExecutor } from './automation-reporting.executor';
import { AutomationReportingScheduleBootstrapService } from './automation-reporting-schedule-bootstrap.service';
import { AutomationReportingService } from './automation-reporting.service';
import { ProjectAutomationFailureRateSnapshot } from './project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from './project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from './project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from './project-dashboard-automation-test-run.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ProjectDashboardAutomationTestRun,
      ProjectAutomationReportingSettings,
      ProjectAutomationFailureRateSnapshot,
      ProjectAutomationFailureRateSnapshotSource,
      TestRun,
      TestRunExecution,
      TestRunItem,
    ]),
    AuditLogModule,
    SchedulerModule,
  ],
  controllers: [AutomationReportingController],
  providers: [
    BuildExclusionsService,
    AutomationReportingReader,
    AutomationReportingService,
    AutomationReportingExecutor,
    AutomationReportingScheduleBootstrapService,
  ],
  exports: [AutomationReportingService, AutomationReportingReader],
})
export class AutomationReportingModule {}
