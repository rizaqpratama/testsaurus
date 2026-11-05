import { AutomationReportingService } from './automation-reporting.service';
function chain(value: unknown) {
  const qb: any = {};
  for (const method of ['innerJoin', 'where', 'select', 'addSelect'])
    qb[method] = vi.fn(() => qb);
  qb.getMany = vi.fn().mockResolvedValue(value);
  qb.getRawOne = vi.fn().mockResolvedValue(value);
  return qb;
}
describe('Existing Error Rate calculation regression', () => {
  let service: AutomationReportingService;
  let snapshots: any,
    sources: any,
    runs: any,
    executions: any,
    items: any,
    selections: any,
    settings: any;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00Z'));
    snapshots = {
      create: vi.fn((v) => v),
      save: vi.fn(async (v) => ({ ...v, id: 1 })),
      findOne: vi.fn(),
    };
    sources = { create: vi.fn((v) => v), save: vi.fn(async (v) => v) };
    runs = { createQueryBuilder: vi.fn(() => chain([])) };
    executions = { find: vi.fn() };
    items = {
      createQueryBuilder: vi.fn(() =>
        chain({ executed: '10', failed: '1', error: '1' }),
      ),
    };
    selections = { find: vi.fn() };
    settings = { findOne: vi.fn() };
    service = new AutomationReportingService(
      { query: vi.fn().mockResolvedValue([]) } as any,
      selections,
      snapshots,
      sources,
      settings,
      runs,
      executions,
      items,
      {} as any,
      {} as any,
      {} as any,
    );
  });
  afterEach(() => vi.useRealTimers());
  it('keeps weighted failed-plus-error numerator, denominator and four-decimal storage', async () => {
    runs.createQueryBuilder.mockReturnValue(
      chain([
        { id: 1, name: 'Large' },
        { id: 2, name: 'Small' },
      ]),
    );
    vi.spyOn(service as any, 'candidatesForRun').mockImplementation(
      async (id: number) => [
        {
          execution: { id, executionIndex: 1, finishedAt: new Date() },
          executedCount: id === 1 ? 100 : 10,
          failedCount: id === 1 ? 20 : 10,
          errorCount: id === 1 ? 10 : 0,
          failureRate: id === 1 ? 30 : 100,
        },
      ],
    );
    await service.calculateProject(7);
    expect(snapshots.save).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: 7,
        executedCount: 110,
        failedCount: 30,
        errorCount: 10,
        failureRate: '36.3636',
        selectedRunCount: 2,
        contributingRunCount: 2,
      }),
    );
    expect(sources.save.mock.calls[0][0]).toHaveLength(2);
  });
  it('keeps IQR filtering and the newest 30 retained results per run', async () => {
    runs.createQueryBuilder.mockReturnValue(chain([{ id: 1, name: 'Run' }]));
    const candidates = Array.from({ length: 40 }, (_, i) => ({
      execution: { id: i + 1, executionIndex: 40 - i, finishedAt: new Date() },
      executedCount: 10,
      failedCount: 1,
      errorCount: 0,
      failureRate: 10,
    }));
    candidates.splice(1, 0, {
      execution: { id: 99, executionIndex: 99, finishedAt: new Date() },
      executedCount: 10,
      failedCount: 10,
      errorCount: 0,
      failureRate: 100,
    });
    vi.spyOn(service as any, 'candidatesForRun').mockResolvedValue(candidates);
    await service.calculateProject(7);
    const saved = sources.save.mock.calls[0][0];
    expect(saved).toHaveLength(30);
    expect(saved.map((v: any) => v.executionId)).not.toContain(99);
    expect(saved[0].executionId).toBe(1);
    expect(saved[29].executionId).toBe(30);
    expect(snapshots.save).toHaveBeenCalledWith(
      expect.objectContaining({ failureRate: '10.0000', executedCount: 300 }),
    );
    const short = [
      { failureRate: 0 },
      { failureRate: 0 },
      { failureRate: 100 },
    ];
    expect((service as any).removeOutliers(short)).toBe(short);
  });
  it('keeps finished eligibility regardless of outcome, 90-day boundary, and item status SQL', async () => {
    const now = Date.now();
    executions.find.mockResolvedValue([
      { id: 1, status: 'failed', finishedAt: new Date(now - 90 * 86400000), executionIndex: 1 },
      {
        id: 2,
        finishedAt: new Date(now - 90 * 86400000 - 1),
        executionIndex: 2,
      },
      { id: 3, status: 'partial', finishedAt: null, executionIndex: 3 },
      { id: 4, status: 'failed', finishedAt: new Date(), executionIndex: 4 },
      { id: 5, status: 'partial', finishedAt: new Date(), executionIndex: 5 },
    ]);
    const valid = chain({ executed: '10', failed: '2', error: '1' }),
      zero = chain({ executed: '0', failed: '0', error: '0' });
    items.createQueryBuilder
      .mockReturnValueOnce(valid)
      .mockReturnValueOnce(zero)
      .mockReturnValueOnce(chain({ executed: '5', failed: '1', error: '0' }));
    const result = await (service as any).candidatesForRun(5);
    expect(executions.find).toHaveBeenCalledWith({
      where: { testRunId: 5 },
      order: { finishedAt: 'DESC', executionIndex: 'DESC' },
    });
    expect(result).toHaveLength(2);
    expect(result[0].failureRate).toBe(30);
    expect(valid.select.mock.calls[0][0]).toContain(
      "IN ('passed', 'failed', 'error')",
    );
    expect(result[1]).toMatchObject({ executedCount: 5, failedCount: 1, failureRate: 20 });
    expect(items.createQueryBuilder).toHaveBeenCalledTimes(3);
  });
  it('saves null when no eligible results exist', async () => {
    await service.calculateProject(7);
    expect(snapshots.save).toHaveBeenCalledWith(
      expect.objectContaining({ failureRate: null, executedCount: 0 }),
    );
    expect(sources.save).not.toHaveBeenCalled();
  });
  it('preserves availability states and adds a compatible snapshot identity', async () => {
    selections.find.mockResolvedValue([]);
    expect((await service.quality(7)).availability).toBe('not_configured');
    selections.find.mockResolvedValue([{}]);
    snapshots.findOne.mockResolvedValue(null);
    expect((await service.quality(7)).availability).toBe('awaiting_refresh');
    const snapshot = {
      id: 9,
      calculatedAt: new Date(),
      contributingRunCount: 0,
      executedCount: 0,
      failedCount: 0,
      errorCount: 0,
      failureRate: null,
    };
    snapshots.findOne.mockResolvedValue(snapshot);
    settings.findOne.mockResolvedValue(null);
    expect(await service.quality(7)).toMatchObject({
      availability: 'no_eligible_results',
      snapshotId: 9,
      failureRate: null,
    });
    snapshots.findOne.mockResolvedValue({
      ...snapshot,
      contributingRunCount: 1,
      failureRate: '12.3456',
    });
    expect((await service.quality(7)).availability).toBe('ready');
    settings.findOne.mockResolvedValue({ updatedAt: new Date(Date.now() + 1) });
    expect((await service.quality(7)).availability).toBe('stale');
    settings.findOne.mockResolvedValue(null);
    snapshots.findOne.mockResolvedValue({
      ...snapshot,
      calculatedAt: new Date(Date.now() - 26 * 3600000 - 1),
    });
    expect((await service.quality(7)).availability).toBe('stale');
  });
});

describe('Existing reporting refresh policy', () => {
  it('retains the existing all-project refresh and 396-day cleanup', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00Z'));
    const selectQ: any = {
      select: vi.fn(function () {
        return this;
      }),
      getRawMany: vi
        .fn()
        .mockResolvedValue([{ projectId: 1 }, { projectId: 2 }]),
    };
    const cleanupQ: any = {
      delete: vi.fn(function () {
        return this;
      }),
      where: vi.fn(function () {
        return this;
      }),
      execute: vi.fn().mockResolvedValue({}),
    };
    const service = new AutomationReportingService(
      {} as any,
      { createQueryBuilder: () => selectQ } as any,
      { createQueryBuilder: () => cleanupQ } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
    const calculate = vi
      .spyOn(service, 'calculateProject')
      .mockResolvedValue(undefined);
    expect(await service.calculateAll()).toEqual({
      projectCount: 2,
      snapshotCount: 2,
    });
    expect(calculate.mock.calls).toEqual([[1], [2]]);
    expect(cleanupQ.where).toHaveBeenCalledWith('calculatedAt < :cutoff', {
      cutoff: new Date(Date.now() - 396 * 86400000),
    });
    vi.useRealTimers();
  });
});
