import { describe, expect, it, vi } from 'vitest';
import { GithubBuildReconcileScheduleBootstrapService } from './github-build-reconcile-schedule-bootstrap.service';

describe('GithubBuildReconcileScheduleBootstrapService', () => {
  it('creates a global enabled five-minute schedule with a five-minute grace period', async () => {
    const scheduler = { list: vi.fn().mockResolvedValue([]), create: vi.fn() };
    await new GithubBuildReconcileScheduleBootstrapService(scheduler as never).onModuleInit();
    expect(scheduler.list).toHaveBeenCalledWith({ projectId: null });
    expect(scheduler.create).toHaveBeenCalledWith({
      name: 'GitHub build reconcile', jobType: 'github-build-reconcile',
      cronExpression: '*/5 * * * *', timezone: 'Asia/Jakarta', isEnabled: true,
      payload: { graceMinutes: 5 },
    });
  });

  it('preserves an existing disabled or customized schedule', async () => {
    const scheduler = {
      list: vi.fn().mockResolvedValue([{ jobType: 'github-build-reconcile', isEnabled: false }]),
      create: vi.fn(),
    };
    await new GithubBuildReconcileScheduleBootstrapService(scheduler as never).onModuleInit();
    expect(scheduler.create).not.toHaveBeenCalled();
  });
});
