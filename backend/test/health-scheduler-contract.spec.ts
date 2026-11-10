import { PartialTaskFailureError } from '../src/platform/public/partial-task-failure.error';
import { ScheduleRunnerService } from '../src/platform/scheduling/schedule-runner.service';
import { AutomationHealthCheckPartialFailureError } from '../src/test-management/public/automation-health-check.errors';

it('keeps health partial failure identity, message, counts and failed scheduler persistence', async () => {
  const result = { scanned: 5, stale: 3, flipped: 2, healthy: 2, unchanged: 0, errors: 1 };
  const error = new AutomationHealthCheckPartialFailureError(result);
  expect(error).toBeInstanceOf(PartialTaskFailureError);
  expect(error.name).toBe('AutomationHealthCheckPartialFailureError');
  const executions = { create: vi.fn((value) => ({ id: 'execution', ...value })), save: vi.fn(async (value) => value) };
  const runner = new ScheduleRunnerService({ update: vi.fn() } as never, executions as never,
    { get: () => ({ execute: async () => { throw error; } }) } as never);
  expect(await runner.run({ id: 'schedule', jobType: 'automation-health-check', executionCount: 0 } as never))
    .toMatchObject({ status: 'failed', result, error: 'Automation health check flipped 2 test case(s) but failed on 1 other(s).' });
});
