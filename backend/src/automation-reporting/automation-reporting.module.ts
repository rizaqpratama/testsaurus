import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogModule } from '../audit-log/audit-log.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { AutomationReportingReader } from './automation-reporting-reader.service';
import { AutomationReportingScheduleBootstrapService } from './automation-reporting-schedule-bootstrap.service';
import { AutomationReportingController } from './automation-reporting.controller';
import { AutomationReportingExecutor } from './automation-reporting.executor';
import { AutomationReportingService } from './automation-reporting.service';
import { BuildExclusionsService } from './build-exclusions.service';
import { ProjectAutomationFailureRateSnapshot } from '../test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource } from '../test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from '../test-execution/domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun } from '../test-execution/domain/project-dashboard-automation-test-run.entity';

@Module({
  imports: [
    TestManagementModule,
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
