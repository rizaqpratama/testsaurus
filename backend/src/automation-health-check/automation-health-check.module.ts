import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestCasesModule } from '../test-cases/test-cases.module';
import { AutomationHealthCheckExecutor } from './automation-health-check.executor';
import { AutomationHealthCheckScheduleBootstrapService } from './automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckService } from './automation-health-check.service';

@Module({
  imports: [SchedulerModule, TestCasesModule],
  providers: [
    AutomationHealthCheckService,
    AutomationHealthCheckExecutor,
    AutomationHealthCheckScheduleBootstrapService,
  ],
  exports: [AutomationHealthCheckService],
})
export class AutomationHealthCheckModule {}
