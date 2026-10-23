import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { UsersModule } from '../users/users.module';
import { TestRunReportsController } from './test-run-reports.controller';
import { TestRunReportsService } from './test-run-reports.service';
import { TestRunReportsWorker } from './test-run-reports.worker';

@Module({
  imports: [StorageModule, UsersModule],
  controllers: [TestRunReportsController],
  providers: [TestRunReportsService, TestRunReportsWorker],
  exports: [TestRunReportsService],
})
export class TestRunReportsModule {}
