import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { AutomationHealthCheckScheduleBootstrapService } from './adapters/automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckExecutor } from './adapters/automation-health-check.executor';
import { TestManagementModule } from './test-management.module';

@Module({
  imports: [SchedulerModule, TestManagementModule],
  providers: [
    AutomationHealthCheckExecutor,
    AutomationHealthCheckScheduleBootstrapService,
  ],
})
export class AutomationHealthCheckModule {}
