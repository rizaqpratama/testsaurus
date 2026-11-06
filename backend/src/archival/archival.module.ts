import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRunsModule } from '../test-runs/test-runs.module';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunArchivalController } from './test-run-archival.controller';
import { TestRunArchivalExecutor } from './test-run-archival.executor';
import { TestRunArchivalPolicyEntity } from './test-run-archival-policy.entity';
import { TestRunArchivalService } from './test-run-archival.service';
import { IsValidRegexConstraint } from './validators/is-valid-regex.validator';

@Module({
  imports: [
    TypeOrmModule.forFeature([TestRunArchivalPolicyEntity, TestRun]),
    TestRunsModule,
  ],
  controllers: [TestRunArchivalController],
  providers: [TestRunArchivalService, TestRunArchivalExecutor, IsValidRegexConstraint],
})
export class ArchivalModule {}
