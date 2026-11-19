import { Injectable } from '@nestjs/common';
import { TestRunReportPollStatus } from '@testsaurus/shared';
import { TestRunReportLifecycle } from '../../domain/test-run-report-lifecycle';

@Injectable()
export class GetTestRunReportStatusUseCase {
  constructor(private readonly lifecycle: TestRunReportLifecycle) {}

  execute(input: { projectId: number; runId: number; build: number }): Promise<TestRunReportPollStatus> {
    return this.lifecycle.getPollStatus(input.projectId, input.runId, input.build);
  }
}
