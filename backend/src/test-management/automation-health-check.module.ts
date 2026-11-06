import { Module } from '@nestjs/common';
import { AutomationHealthCheckScheduleBootstrapService } from './adapters/automation-health-check-schedule-bootstrap.service';
import { AutomationHealthCheckExecutor } from './adapters/automation-health-check.executor';
import { AutomationHealthSchedulePayloadPolicy } from './adapters/automation-health-schedule-payload.policy';
import { TestManagementModule } from './test-management.module';

@Module({
  imports: [TestManagementModule],
  providers: [
    AutomationHealthCheckExecutor,
    AutomationHealthSchedulePayloadPolicy,
    AutomationHealthCheckScheduleBootstrapService,
  ],
})
export class AutomationHealthCheckModule {}
