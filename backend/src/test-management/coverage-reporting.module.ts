import { Module } from '@nestjs/common';
import { CoverageReportingScheduleBootstrapService } from './adapters/coverage-reporting-schedule-bootstrap.service';
import { CoverageReportingExecutor } from './adapters/coverage-reporting.executor';
import { TestManagementModule } from './test-management.module';

@Module({ imports: [TestManagementModule], providers: [CoverageReportingExecutor, CoverageReportingScheduleBootstrapService] })
export class CoverageReportingModule {}
