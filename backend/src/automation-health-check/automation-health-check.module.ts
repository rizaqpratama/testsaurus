import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { AutomationHealthCheckScheduleBootstrapService } from './automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckExecutor } from './automation-health-check.executor';

@Module({
  imports: [SchedulerModule, TestManagementModule],
  providers: [
    AutomationHealthCheckExecutor,
    AutomationHealthCheckScheduleBootstrapService,
  ],
})
export class AutomationHealthCheckModule {}
