import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { TestRunsModule } from '../test-runs/test-runs.module';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunArchivalController } from './test-run-archival.controller';
import { TestRunArchivalExecutor } from './test-run-archival.executor';
import { TestRunArchivalPolicyEntity } from '../test-execution/domain/test-run-archival-policy.entity';
import { TestRunArchivalService } from './test-run-archival.service';
import { IsValidRegexConstraint } from './validators/is-valid-regex.validator';

@Module({
  imports: [
    TypeOrmModule.forFeature([TestRunArchivalPolicyEntity, ScheduleExecution, TestRun]),
    SchedulerModule,
    TestRunsModule,
  ],
  controllers: [TestRunArchivalController],
  providers: [TestRunArchivalService, TestRunArchivalExecutor, IsValidRegexConstraint],
})
export class ArchivalModule {}
