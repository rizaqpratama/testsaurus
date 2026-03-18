import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRunsService } from './test-runs.service';
import { TestRunsController } from './test-runs.controller';

@Module({
  imports: [TypeOrmModule.forFeature([TestRun, TestRunItem, TestRunArtifact, TestCase])],
  controllers: [TestRunsController],
  providers: [TestRunsService],
})
export class TestRunsModule {}
