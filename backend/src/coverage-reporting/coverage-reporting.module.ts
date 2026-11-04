import { Module } from '@nestjs/common';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { TestManagementModule } from '../test-management/test-management.module';
import { CoverageReportingScheduleBootstrapService } from './coverage-reporting-schedule-bootstrap.service';
import { CoverageReportingExecutor } from './coverage-reporting.executor';

@Module({ imports: [TestManagementModule, SchedulerModule], providers: [CoverageReportingExecutor, CoverageReportingScheduleBootstrapService] })
export class CoverageReportingModule {}
