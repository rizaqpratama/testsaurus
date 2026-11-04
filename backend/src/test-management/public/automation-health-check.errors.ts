import type { AutomationHealthCheckResult } from '@testsaurus/shared';
import { PartialTaskFailureError } from '../../platform/public/partial-task-failure.error';

export class AutomationHealthCheckPartialFailureError extends PartialTaskFailureError<AutomationHealthCheckResult> {
  constructor(result: AutomationHealthCheckResult) {
    super(
      `Automation health check flipped ${result.flipped} test case(s) but failed on ${result.errors} other(s).`,
      result,
    );
    this.name = 'AutomationHealthCheckPartialFailureError';
  }
}
