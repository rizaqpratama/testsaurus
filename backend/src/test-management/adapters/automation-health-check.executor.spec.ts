import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationHealthCheckExecutor } from './automation-health-check.executor';

describe('AutomationHealthCheckExecutor', () => {
  let service: {
    parseInactivityDays: ReturnType<typeof vi.fn>;
    run: ReturnType<typeof vi.fn>;
  };
  let executor: AutomationHealthCheckExecutor;

  beforeEach(() => {
    service = {
      parseInactivityDays: vi.fn(),
      run: vi.fn(),
    };
    executor = new AutomationHealthCheckExecutor(service as never);
  });

  it('uses the configured job type', () => {
    expect(executor.type).toBe('test-case-automation-health-check');
  });

  it('delegates to the service with parsed inactivity days', async () => {
    service.parseInactivityDays.mockReturnValue(7);
    service.run.mockResolvedValue({
      scanned: 1,
      stale: 0,
      flipped: 0,
      healthy: 1,
      unchanged: 0,
      errors: 0,
    });

    const result = await executor.execute(
      { inactivityDays: 7 },
      {
        scheduleId: 'schedule-1',
        executionId: 'execution-1',
        attempt: 1,
        logger: { log: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn(), verbose: vi.fn() } as never,
      },
    );

    expect(service.parseInactivityDays).toHaveBeenCalledWith({ inactivityDays: 7 });
    expect(service.run).toHaveBeenCalledWith(7);
    expect(result).toEqual({
      scanned: 1,
      stale: 0,
      flipped: 0,
      healthy: 1,
      unchanged: 0,
      errors: 0,
    });
  });
});
