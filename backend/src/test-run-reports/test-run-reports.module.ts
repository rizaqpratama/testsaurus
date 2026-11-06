import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TestRunReportAttachment } from './test-run-report-attachment.entity';
import { TestRunReportGeneration } from './test-run-report-generation.entity';
import { TestRunReportScenario } from './test-run-report-scenario.entity';
import { TestRunReportSource } from './test-run-report-source.entity';
import { TestRunReportsController } from './test-run-reports.controller';
import { TestRunReportsService } from './test-run-reports.service';
import { TestRunReportsWorkerService } from './test-run-reports-worker.service';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunIngest } from '../test-runs/test-run-ingest.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { StorageModule } from '../platform/public/storage.module';

@Module({
  imports: [
    StorageModule,
    TypeOrmModule.forFeature([
      TestRunReportSource,
      TestRunReportGeneration,
      TestRunReportScenario,
      TestRunReportAttachment,
      TestRunExecution,
      TestRun,
      TestRunItem,
      TestRunIngest,
    ]),
  ],
  controllers: [TestRunReportsController],
  providers: [TestRunReportsService, TestRunReportsWorkerService],
  exports: [TestRunReportsService],
})
export class TestRunReportsModule {}
