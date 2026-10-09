import { AutomationReportingReader } from './automation-reporting-reader.service';
const row = (extra = {}) => ({
  id: 1,
  projectId: 7,
  calculatedAt: new Date('2026-10-01T00:10:00Z'),
  selectedRunCount: 3,
  contributingRunCount: 1,
  executedCount: 10,
  failedCount: 2,
  errorCount: 1,
  failureRate: '30.0000',
  ...extra,
});
function query(rows: any[]) {
  const qb: any = {};
  for (const method of [
    'where',
    'andWhere',
    'orderBy',
    'addOrderBy',
    'take',
    'select',
    'addSelect',
  ])
    qb[method] = vi.fn(() => qb);
  qb.getMany = vi.fn().mockResolvedValue(rows);
  qb.getRawOne = vi
    .fn()
    .mockResolvedValue({ executed: '10', failed: '2', error: '1', runs: '1' });
  return qb;
}
describe('Saved calculation readers', () => {
  let reader: AutomationReportingReader,
    snapshots: any,
    sources: any,
    runs: any,
    executions: any,
    reporting: any,
    qb: any;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-07T12:00:00Z'));
    qb = query([
      row(),
      row({
        id: 2,
        calculatedAt: new Date('2026-10-03T00:10:00Z'),
        failureRate: null,
        contributingRunCount: 0,
      }),
    ]);
    snapshots = {
      createQueryBuilder: vi.fn(() => qb),
      findOne: vi.fn().mockResolvedValue(row()),
    };
    sources = {
      createQueryBuilder: vi.fn(() => query([])),
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    runs = { find: vi.fn().mockResolvedValue([]) };
    executions = { find: vi.fn().mockResolvedValue([]) };
    reporting = {
      quality: vi.fn().mockResolvedValue({
        availability: 'not_configured',
        selectedRunCount: 0,
        calculatedAt: null,
      }),
    };
    reader = new AutomationReportingReader(
      snapshots,
      sources,
      { findOne: vi.fn().mockResolvedValue(null) } as any,
      runs,
      executions,
      reporting,
    );
  });
  afterEach(() => vi.useRealTimers());
  it('uses inclusive/exclusive calculation bounds and deterministic timestamp/ID order', async () => {
    const history = await reader.history(7, {
      from: '2026-10-01T00:00:00Z',
      to: '2026-10-04T00:00:00Z',
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      'snapshot.calculatedAt >= :from AND snapshot.calculatedAt < :to',
      {
        from: new Date('2026-10-01T00:00:00Z'),
        to: new Date('2026-10-04T00:00:00Z'),
      },
    );
    expect(qb.addOrderBy).toHaveBeenCalledWith('snapshot.id', 'ASC');
    expect(history.latest).toMatchObject({ snapshotId: 2, failureRate: null });
    expect(history.points[0].selectedRunCount).toBe(3);
    expect(history.current.selectedRunCount).toBe(0);
    expect(history.metadata.missingDays).toEqual(['2026-10-02']);
    expect(history.points[0].failureRate).toBe(30);
  });
  it('never substitutes an out-of-period snapshot for an empty period', async () => {
    qb.getMany.mockResolvedValue([]);
    const history = await reader.history(7, {
      from: '2026-10-05T00:00:00Z',
      to: '2026-10-06T00:00:00Z',
    });
    expect(history.latest).toBeNull();
    expect(history.latestOverall).toMatchObject({
      snapshotId: 1,
      failureRate: 30,
    });
    expect(history.metadata.missingDays).toEqual(['2026-10-05']);
  });
  it('reports expired-history periods and bounds range/query size', async () => {
    const history = await reader.history(7, {
      from: '2025-01-01T00:00:00Z',
      to: '2025-01-03T00:00:00Z',
    });
    expect(history.metadata.partialHistory).toBe(true);
    await expect(
      reader.history(7, {
        from: '2025-01-01T00:00:00Z',
        to: '2026-10-03T00:00:00Z',
      }),
    ).rejects.toThrow('396');
    qb.getMany.mockResolvedValue(Array(2001).fill(row()));
    await expect(
      reader.history(7, {
        from: '2026-10-01T00:00:00Z',
        to: '2026-10-04T00:00:00Z',
      }),
    ).rejects.toThrow('shorter');
  });
  it('refuses a foreign or expired snapshot before touching saved sources', async () => {
    snapshots.findOne.mockResolvedValue(null);
    await expect(reader.contributors(8, 1)).rejects.toThrow('unavailable');
    expect(snapshots.findOne).toHaveBeenCalledWith({
      where: { id: 1, projectId: 8 },
    });
    expect(sources.findAndCount).not.toHaveBeenCalled();
  });
  it('keeps saved evidence after live deletion and flags incomplete evidence', async () => {
    sources.findAndCount.mockResolvedValue([
      [
        {
          id: 1,
          snapshotId: 1,
          testRunId: 4,
          testRunName: 'Saved name',
          executionId: 6,
          executionIndex: 2,
          finishedAt: new Date(),
          executedCount: 10,
          failedCount: 2,
          errorCount: 1,
          failureRate: '30.0000',
        },
      ],
      1,
    ]);
    const result = await reader.contributors(7, 1);
    expect(result.evidence.complete).toBe(true);
    expect(result.rows[0]).toMatchObject({
      testRunName: 'Saved name',
      failureRate: 30,
      navigation: { available: false, externalUrl: null },
    });
    const incomplete = query([]);
    incomplete.getRawOne.mockResolvedValue({
      executed: '0',
      failed: '0',
      error: '0',
      runs: '0',
    });
    sources.createQueryBuilder.mockReturnValue(incomplete);
    expect((await reader.contributors(7, 1)).evidence.complete).toBe(false);
  });
  it('links only the exact still-existing build and caps pagination', async () => {
    sources.findAndCount.mockResolvedValue([
      [
        {
          id: 1,
          testRunId: 4,
          testRunName: 'Run',
          executionId: 6,
          executionIndex: 2,
          finishedAt: new Date(),
          executedCount: 10,
          failedCount: 2,
          errorCount: 1,
          failureRate: '30.0000',
        },
      ],
      1,
    ]);
    runs.find.mockResolvedValue([{ id: 4 }]);
    executions.find.mockResolvedValue([
      {
        id: 6,
        testRunId: 4,
        executionIndex: 2,
        githubWorkflowUrl: 'https://github.com/build',
      },
    ]);
    expect((await reader.contributors(7, 1)).rows[0].navigation.available).toBe(
      true,
    );
    executions.find.mockResolvedValue([
      { id: 6, testRunId: 4, executionIndex: 3 },
    ]);
    expect((await reader.contributors(7, 1)).rows[0].navigation.available).toBe(
      false,
    );
    await expect(reader.contributors(7, 1, 0, 101)).rejects.toThrow(
      'pagination',
    );
  });
});
