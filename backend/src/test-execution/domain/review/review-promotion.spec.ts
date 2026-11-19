import { createCatalogReviewDependencies } from '../../../../test/fixtures/catalog-review.fixture';
import { ReviewPromotion } from './review-promotion';

describe('Run-scoped review promotion', () => {
  const actor = { id: 42, sub: 'auth0|reviewer' };

  function harness(mode: 'automated' | 'manual' = 'automated', options: {
    coverage?: string; member?: boolean; runExists?: boolean; runRemoved?: boolean; caseExists?: boolean;
  } = {}) {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.includes('FOR UPDATE')) return options.caseExists === false ? [] : [{ id: 1, automationTestCoverage: options.coverage ?? 'stale' }];
      if (sql.startsWith('SELECT "executionMode"')) return options.runRemoved ? [] : [{ executionMode: mode }];
      if (sql.includes('FOR SHARE OF')) return options.member === false ? [] : [{}];
      return [];
    });
    const db = { query: vi.fn().mockResolvedValue(options.runExists === false ? [] : [{ id: 10 }]),
      transaction: vi.fn().mockImplementation((fn) => fn({ query })) };
    const invalidateProjectCaches = vi.fn();
    const del = vi.fn();
    const service = new ReviewPromotion(db as any, { invalidateProjectCaches } as any, { del } as any, ...createCatalogReviewDependencies({ query } as any, { current: () => ({}), within: (_scope, operation) => operation() } as any));
    return { service, db, query, invalidateProjectCaches, del };
  }

  it.each(['automated', 'manual'] as const)('locks and revalidates %s run membership before a single source/audit write', async (mode) => {
    const { service, db, query, invalidateProjectCaches, del } = harness(mode);
    expect(await service.promote(1, [1, 1], actor, 10)).toEqual({ results: [{ id: 1, status: 'success' }] });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('"projectId" = $2'), [10, 1]);
    expect(db.transaction).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('"projectId" = $2 AND "deletedAt" IS NULL FOR UPDATE'), [1, 1]);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('"projectId" = $2 FOR SHARE'), [10, 1]);
    const [sql, params] = query.mock.calls.find(([sql]) => sql.includes('FOR SHARE OF'))!;
    expect(params).toEqual([1, 1, 10]);
    expect(sql).toContain('run.id = $3');
    expect(sql).toContain('run."projectId" = $2');
    if (mode === 'manual') {
      expect(sql).toContain('FOR SHARE OF item, run');
      expect(sql).toContain('item."testRunExecutionId" = run."currentExecutionId"');
      expect(sql).toContain('run."executionMode" = \'manual\'');
      expect(sql).not.toContain('test_run_configured_test_cases');
    } else {
      expect(sql).toContain('FOR SHARE OF membership, run');
      expect(sql).toContain('test_run_configured_test_cases');
      expect(sql).toContain('run."executionMode" = \'automated\'');
    }
    expect(query.mock.calls.filter(([sql]) => sql.startsWith('UPDATE test_cases'))).toHaveLength(1);
    expect(query.mock.calls.filter(([sql]) => sql.startsWith('INSERT INTO audit_logs'))).toHaveLength(1);
    expect(query.mock.calls.every(([sql]) => !/^(UPDATE|DELETE FROM|INSERT INTO) test_run/.test(sql))).toBe(true);
    expect(invalidateProjectCaches).toHaveBeenCalledWith(1);
    expect(del).toHaveBeenCalledWith('audit:actors:TestCase:1');
  });

  it('rejects a missing or wrong-project run before processing cases', async () => {
    const { service, db } = harness('automated', { runExists: false });
    await expect(service.promote(1, [1], actor, 10)).rejects.toThrow('Test run not found in this project');
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it.each([
    { coverage: 'auto' }, { member: false }, { runRemoved: true }, { caseExists: false },
  ])('skips changed eligibility without writes or invalidation: %j', async (options) => {
    const { service, query, invalidateProjectCaches } = harness('manual', options);
    const result = await service.promote(1, [1], actor, 10);
    expect(result.results[0].status).toBe('skipped');
    expect(query.mock.calls.some(([sql]) => sql.startsWith('UPDATE') || sql.startsWith('INSERT'))).toBe(false);
    expect(invalidateProjectCaches).not.toHaveBeenCalled();
  });

  it('keeps workspace promotion restricted to configured automated membership', async () => {
    const { service, db, query } = harness('manual', { member: false });
    const result = await service.promote(1, [1], actor);
    expect(result.results[0]).toMatchObject({ status: 'skipped', reason: 'No configured automated run membership remains.' });
    expect(db.query).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('test_run_configured_test_cases'), [1, 1]);
    expect(query.mock.calls.some(([sql]) => sql.includes('test_run_items'))).toBe(false);
  });
});
