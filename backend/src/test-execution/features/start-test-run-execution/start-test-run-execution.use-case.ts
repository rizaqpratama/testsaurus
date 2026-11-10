import { Injectable } from '@nestjs/common';
import { TestRunExecutionTrigger } from '@testsaurus/shared';
import { } from '../../../identity/public/identity-audit.facade';
import { AuditActor } from '../../../identity/public/audit-record';
import { TestRun } from '../../domain/test-run.entity';
import { GithubDispatchContext } from '../../domain/test-run-support';
import { ExecutionStarter } from '../../domain/execution-starter';

@Injectable()
export class StartTestRunExecutionUseCase {
  constructor(private readonly starter: ExecutionStarter) {}

  execute(input: { runId: number; actor?: AuditActor; opts?: { trigger?: TestRunExecutionTrigger; automationContext?: GithubDispatchContext } }): Promise<TestRun> {
    const { runId, actor = { id: null, sub: null }, opts } = input;
    return this.starter.startNewExecution(runId, actor, opts);
  }
}
