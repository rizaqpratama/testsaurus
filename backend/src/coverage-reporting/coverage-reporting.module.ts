import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { Project } from '../projects/project.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { ProjectTestCoverageSnapshot } from './project-test-coverage-snapshot.entity';
import { CoverageReportingService } from './coverage-reporting.service';
import { CoverageReportingReader } from './coverage-reporting.reader';
import { CoverageReportingExecutor } from './coverage-reporting.executor';
import { CoverageReportingScheduleBootstrapService } from './coverage-reporting-schedule-bootstrap.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, TestCase, ProjectTestCoverageSnapshot]),
    SchedulerModule,
  ],
  providers: [
    CoverageReportingService,
    CoverageReportingReader,
    CoverageReportingExecutor,
    CoverageReportingScheduleBootstrapService,
  ],
  exports: [CoverageReportingReader],
})
export class CoverageReportingModule {}
