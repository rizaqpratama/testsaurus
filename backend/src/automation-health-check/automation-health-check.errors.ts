import type { AutomationHealthCheckResult } from '@testsaurus/shared';

export class AutomationHealthCheckPartialFailureError extends Error {
  readonly result: AutomationHealthCheckResult;

  constructor(result: AutomationHealthCheckResult) {
    super(
      `Automation health check flipped ${result.flipped} test case(s) but failed on ${result.errors} other(s).`,
    );
    this.name = 'AutomationHealthCheckPartialFailureError';
    this.result = result;
  }
}
