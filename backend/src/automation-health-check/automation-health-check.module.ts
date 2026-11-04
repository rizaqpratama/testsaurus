import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { AutomationHealthCheckScheduleBootstrapService } from './automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckExecutor } from './automation-health-check.executor';
import { AutomationHealthCheckService } from './automation-health-check.service';

@Module({
  imports: [SchedulerModule, TestManagementModule],
  providers: [
    AutomationHealthCheckService,
    AutomationHealthCheckExecutor,
    AutomationHealthCheckScheduleBootstrapService,
  ],
  exports: [AutomationHealthCheckService],
})
export class AutomationHealthCheckModule {}
