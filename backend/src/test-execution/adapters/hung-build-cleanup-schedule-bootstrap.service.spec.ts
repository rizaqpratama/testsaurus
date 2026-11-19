import { afterEach, describe, expect, it, vi } from 'vitest';
import { HungBuildCleanupScheduleBootstrapService } from './hung-build-cleanup-schedule-bootstrap.service';

describe('HungBuildCleanupScheduleBootstrapService', () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ['6', 6],
    ['0', 24],
    ['abc', 24],
    ['', 24],
  ])('seeds the timeout from HUNG_BUILD_MAX_AGE_HOURS=%s as %i hours', async (value, hours) => {
    vi.stubEnv('HUNG_BUILD_MAX_AGE_HOURS', value);
    const scheduler = { list: vi.fn().mockResolvedValue([]), create: vi.fn() };
    await new HungBuildCleanupScheduleBootstrapService(scheduler as never).onModuleInit();
    expect(scheduler.create).toHaveBeenCalledWith(expect.objectContaining({ payload: { maxAgeHours: hours } }));
  });

  it('creates a global enabled nightly schedule with a 24-hour timeout', async () => {
    const scheduler = { list: vi.fn().mockResolvedValue([]), create: vi.fn() };
    await new HungBuildCleanupScheduleBootstrapService(scheduler as never).onModuleInit();
    expect(scheduler.list).toHaveBeenCalledWith({ projectId: null });
    expect(scheduler.create).toHaveBeenCalledWith({
      name: 'Nightly hung build cleanup', jobType: 'hung-build-cleanup',
      cronExpression: '0 1 * * *', timezone: 'Asia/Jakarta', isEnabled: true,
      payload: { maxAgeHours: 24 },
    });
  });

  it('preserves an existing disabled or customized schedule', async () => {
    const scheduler = {
      list: vi.fn().mockResolvedValue([{ jobType: 'hung-build-cleanup', isEnabled: false }]),
      create: vi.fn(),
    };
    await new HungBuildCleanupScheduleBootstrapService(scheduler as never).onModuleInit();
    expect(scheduler.create).not.toHaveBeenCalled();
  });
});
