import { Injectable } from '@nestjs/common';
import {
  TaskExecutor,
  type ExecutionContext,
} from '../scheduler/task-executor.interface';
import { CoverageReportingService } from './coverage-reporting.service';

@Injectable()
export class CoverageReportingExecutor implements TaskExecutor {
  readonly type = 'project-test-coverage';
  constructor(private readonly service: CoverageReportingService) {}
  execute(_payload: unknown, _context: ExecutionContext) {
    return this.service.captureAll();
  }
}
