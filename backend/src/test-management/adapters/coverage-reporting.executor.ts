import { Injectable } from '@nestjs/common';
import {
  TaskExecutor,
  type ExecutionContext,
} from '../../platform/public/task-executor.interface';
import { CoverageFacade } from '../public/coverage.facade';

@Injectable()
export class CoverageReportingExecutor implements TaskExecutor {
  readonly type = 'project-test-coverage';
  constructor(private readonly service: CoverageFacade) {}
  execute(_payload: unknown, _context: ExecutionContext) {
    return this.service.captureAll();
  }
}
