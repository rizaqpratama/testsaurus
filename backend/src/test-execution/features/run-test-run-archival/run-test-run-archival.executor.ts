import { Injectable } from '@nestjs/common';
import type { TestRunArchivalExecutionResult } from '@testsaurus/shared';
import { TaskExecutor, type ExecutionContext } from '../../../platform/public/task-executor.interface';
import { RunTestRunArchivalUseCase } from './run-test-run-archival.use-case';

/** Scheduler adapter: runs an archival policy when its schedule fires. */
@Injectable()
export class TestRunArchivalExecutor implements TaskExecutor {
  readonly type = 'test-run-archival';

  constructor(private readonly archival: RunTestRunArchivalUseCase) {}

  execute(payload: unknown, context: ExecutionContext): Promise<TestRunArchivalExecutionResult> {
    return this.archival.execute({ payload, executionId: context.executionId });
  }
}
