import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { AutomationRepairsController, AutomationRepairsWorkerController } from './automation-repairs.controller';
import { AutomationRepairsService } from './automation-repairs.service';
import { AutomationRepairWorkerTokenGuard } from './automation-repair-worker-token.guard';

@Module({
  imports: [TypeOrmModule.forFeature([
    TestRun,
    TestRunExecution,
    TestRunItem,
    AutomationRepairJob,
    AutomationRepairJobEvent,
  ])],
  controllers: [AutomationRepairsController, AutomationRepairsWorkerController],
  providers: [AutomationRepairsService, AutomationRepairWorkerTokenGuard],
})
export class AutomationRepairsModule {}
