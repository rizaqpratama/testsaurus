import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { CoverageReportingScheduleBootstrapService } from './adapters/coverage-reporting-schedule-bootstrap.service';
import { CoverageReportingExecutor } from './adapters/coverage-reporting.executor';
import { TestManagementModule } from './test-management.module';

@Module({ imports: [TestManagementModule, SchedulerModule], providers: [CoverageReportingExecutor, CoverageReportingScheduleBootstrapService] })
export class CoverageReportingModule {}
