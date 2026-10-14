import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { AutomationRepairSchedulerService } from './automation-repair-scheduler.service';
import { nextRepairSchedule } from './automation-repair-schedule';
import { Scope } from '../common/scopes';

describe('daily repair scheduling', () => {
  let service: AutomationRepairSchedulerService;
  let config: Record<string, unknown>;
  let query: Record<string, ReturnType<typeof vi.fn>>;
  let runner: { connect: ReturnType<typeof vi.fn>; release: ReturnType<typeof vi.fn>; query: ReturnType<typeof vi.fn>; manager: Record<string, ReturnType<typeof vi.fn>> };
  let settings: Record<string, ReturnType<typeof vi.fn>>;
  let repairs: { createForExecution: ReturnType<typeof vi.fn> };
  let roles: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    config = { projectId: 1, queueMode: 'daily', dailyTime: '02:00', timeZone: 'Asia/Jakarta', scheduledByUserId: 5, nextScheduledAt: new Date(Date.now() - 60000) };
    query = Object.fromEntries(['innerJoin', 'where', 'andWhere', 'orderBy'].map(k => [k, vi.fn().mockImplementation(() => query)]));
    query.getMany = vi.fn().mockResolvedValue([{ id: 116, currentExecutionId: 164 }]);
    runner = { connect: vi.fn(), release: vi.fn(), query: vi.fn().mockResolvedValue([{ locked: true }]), manager: {
      findOneBy: vi.fn().mockResolvedValue({ id: 5, isSuperAdmin: false }), getRepository: vi.fn().mockReturnValue({ createQueryBuilder: () => query }),
      find: vi.fn().mockResolvedValue([{ id: 1, tcRefId: 'TC-1', executionStatus: 'failed' }, { id: 2, tcRefId: 'TC-2', executionStatus: 'passed' }]),
    } };
    settings = { find: vi.fn().mockResolvedValue([config]), findOneBy: vi.fn(async () => config), update: vi.fn() };
    repairs = { createForExecution: vi.fn() };
    roles = vi.fn().mockResolvedValue([{ scopes: [Scope.WRITE_TEST_RUNS] }]);
    service = new AutomationRepairSchedulerService({ createQueryRunner: () => runner } as never, settings as never, repairs as never, { getUserProjectRoles: roles } as never);
  });
  it('uses the configured timezone and moves to tomorrow after the daily time', () => {
    expect(nextRepairSchedule('02:00', 'Asia/Jakarta', new Date('2026-10-14T18:00:00Z')).toISOString()).toBe('2026-10-14T19:00:00.000Z');
    expect(nextRepairSchedule('02:00', 'Asia/Jakarta', new Date('2026-10-14T20:00:00Z')).toISOString()).toBe('2026-10-15T19:00:00.000Z');
  });
  it('rejects invalid time and timezone', () => {
    expect(() => nextRepairSchedule('24:01', 'UTC', new Date())).toThrow();
    expect(() => nextRepairSchedule('02:00', 'invalid-zone', new Date())).toThrow();
  });
  it('queues only failed leaf cases from the current, opted-in, fully ingested execution', async () => {
    await service.queueDue();
    expect(query.where).toHaveBeenCalledWith(expect.stringContaining('repairAgentEnabled = true'), expect.anything());
    expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('test_run_ingests'));
    expect(runner.manager.find).toHaveBeenCalledWith(TestRunItem, expect.objectContaining({ where: { testRunId: 116, testRunExecutionId: 164 } }));
    expect(repairs.createForExecution).toHaveBeenCalledWith(116, 5, { executionId: 164, itemIds: [1] });
    expect(settings.update).toHaveBeenCalledWith(expect.objectContaining({ projectId: 1, dailyTime: '02:00', timeZone: 'Asia/Jakarta' }), expect.objectContaining({ scheduleError: null, nextScheduledAt: expect.any(Date) }));
    expect(runner.release).toHaveBeenCalled();
  });
  it('does not queue when another backend holds the project schedule lock', async () => {
    runner.query.mockResolvedValue([{ locked: false }]); await service.queueDue(); expect(repairs.createForExecution).not.toHaveBeenCalled(); expect(settings.update).not.toHaveBeenCalled();
  });
  it('rechecks settings after taking the lock', async () => {
    settings.findOneBy.mockResolvedValue({ ...config, queueMode: 'manual' }); await service.queueDue(); expect(repairs.createForExecution).not.toHaveBeenCalled();
  });
  it('revoked schedule ownership blocks automatic jobs and records the reason', async () => {
    roles.mockResolvedValue([]); await service.queueDue(); expect(repairs.createForExecution).not.toHaveBeenCalled(); expect(settings.update.mock.calls[0][1].scheduleError).toMatch(/permission/);
  });
  it('batches failures to the worker limit and continues after one run fails', async () => {
    query.getMany.mockResolvedValue([{ id: 116, currentExecutionId: 164 }, { id: 117, currentExecutionId: 165 }]);
    runner.manager.find.mockResolvedValue(Array.from({ length: 21 }, (_, i) => ({ id: i + 1, tcRefId: `TC-${i}`, executionStatus: 'failed' })));
    repairs.createForExecution.mockRejectedValueOnce(new Error('unavailable'));
    await service.queueDue(); expect(repairs.createForExecution).toHaveBeenCalledTimes(3); expect(settings.update.mock.calls[0][1].scheduleError).toMatch(/Run #116/);
  });
});
