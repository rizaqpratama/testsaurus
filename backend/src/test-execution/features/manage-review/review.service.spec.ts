import { createCatalogReviewDependencies } from '../../../../test/fixtures/catalog-review.fixture';
import { ReviewQueryDto } from './review-query.dto';
import { ReviewService } from './review.service';

describe('Review list filters', () => {
  it.each([
    { queue: 'stale' as const, runId: undefined, mode: 'automated' },
    { queue: 'multiple-measured-runs' as const, runId: undefined, mode: 'automated' },
    { queue: 'stale' as const, runId: 10, mode: 'automated' },
    { queue: 'stale' as const, runId: 13, mode: 'manual' },
  ])('intersects filters with $queue / $mode / $runId before counting and paging', async ({ queue, runId, mode }) => {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.startsWith('SELECT id, name')) return [{ id: runId, name: 'Run', executionMode: mode }];
      if (sql.startsWith('SELECT COUNT')) return [{ total: 0 }];
      return [];
    });
    const transaction = vi.fn().mockImplementation((_isolation, fn) => fn({ query }));
    const service = new ReviewService({ transaction } as any, {} as any, {} as any, ...createCatalogReviewDependencies({ query } as any, { current: () => ({}), within: (_scope, operation) => operation() } as any), {} as any);
    const result = await service.list(1, queue, Object.assign(new ReviewQueryDto(), {
      page: 2, q: 'TC-1', status: ['active', 'deprecated'], priority: ['high'], automationTestCoverage: ['stale'],
      tags: ["SMOKE' OR TRUE --"], metadata: [{ key: 'area', value: 'checkout' }, { key: 'env', value: 'prod' }],
    }), runId);
    expect(transaction).toHaveBeenCalledWith('REPEATABLE READ', expect.any(Function));
    const [countSql, countParams] = query.mock.calls.find(([sql]) => sql.startsWith('SELECT COUNT(*)'))!;
    const [pageSql, pageParams] = query.mock.calls.find(([sql]) => sql.startsWith('SELECT tc.id, tc."refId"'))!;
    const where = countSql.slice(countSql.indexOf('FROM jsonb_to_recordset'));
    expect(pageSql).toContain(where);
    expect(where).toContain('tc."projectId" = $1');
    const [catalogSql, catalogParams] = query.mock.calls.find(([sql]) => sql.startsWith('SELECT tc.id, tc."projectId"'))!;
    expect(catalogSql).toContain('tc."status" = ANY(');
    expect(catalogSql).toContain('FROM "test_case_tags"');
    expect(catalogSql.match(/FROM "test_case_metadata"/g)).toHaveLength(2);
    expect(catalogSql).not.toContain("SMOKE' OR TRUE");
    expect(catalogParams).toEqual([1, ['active', 'deprecated'], ['high'], ['stale'],
      ["smoke' or true --"], 'area', '%checkout%', 'env', '%prod%', 'TC-1']);
    expect(countParams).toEqual([1, ...(runId ? [runId] : []), '[]']);
    expect(pageParams).toEqual([...countParams, 100, 100]);
    if (mode === 'manual') {
      expect(where).toContain('item."testRunExecutionId" = run."currentExecutionId"');
    } else {
      expect(where).toContain('test_run_configured_test_cases membership');
      if (queue === 'multiple-measured-runs') expect(where).toContain('COUNT(DISTINCT run.id)');
      else expect(where).toContain('tc."automationTestCoverage" = \'stale\'');
    }
    expect(result.meta).toMatchObject({ total: 0, limit: 100, page: 2 });
  });
});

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
    const service = new ReviewService(db as any, { invalidateProjectCaches } as any, { del } as any, ...createCatalogReviewDependencies({ query } as any, { current: () => ({}), within: (_scope, operation) => operation() } as any), {} as any);
    return { service, db, query, invalidateProjectCaches, del };
  }

  it.each(['automated', 'manual'] as const)('locks and revalidates %s run membership before a single source/audit write', async (mode) => {
    const { service, db, query, invalidateProjectCaches, del } = harness(mode);
    expect(await service.promote(1, [1, 1], actor, 10)).toEqual({ results: [{ id: 1, status: 'success' }] });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('"projectId" = $2'), [10, 1]);
    expect(db.transaction).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith(expect.stringContaining('"projectId" = $2 FOR UPDATE'), [1, 1]);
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

describe('Run-scoped invalid Gherkin', () => {
  const valid = 'Feature: ok\n  Scenario: fine\n    Given a step';
  const invalid = 'Feature: bad\n  Scenario: broken\n    Given a step\n    BLA BLA BLA';
  const service = (mode: string, members: number[], definitions: unknown[]) => {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.startsWith('SELECT id, name')) return mode ? [{ id: 14, name: 'Run', executionMode: mode }] : [];
      return members.map((id) => ({ id }));
    });
    const transaction = vi.fn().mockImplementation((_isolation, fn) => fn({ query }));
    const projectCaseIds = vi.fn().mockResolvedValue([1, 2, 3]);
    const runnableDefinitions = vi.fn().mockResolvedValue(definitions);
    const scope = {};
    const svc = new ReviewService({ transaction } as any, {} as any, {} as any, { projectCaseIds } as any,
      { current: () => scope } as any, { runnableDefinitions } as any);
    return { query, svc, projectCaseIds, runnableDefinitions, scope };
  };

  it.each([
    ['automated', 'test_run_configured_test_cases membership'],
    ['manual', 'item."testRunExecutionId" = run."currentExecutionId"'],
  ])('uses the %s start-gate membership regardless of coverage and lists each invalid case once', async (mode, fragment) => {
    const { query, svc, projectCaseIds, runnableDefinitions, scope } = service(mode, [1, 2], [
      { id: 2, refId: 'TC-2', title: 'Bad', content: invalid },
      { id: 1, refId: 'TC-1', title: 'Good', content: valid },
    ]);
    const result = await svc.listInvalidGherkin(1, 14, Object.assign(new ReviewQueryDto(), {}));
    const [sql, params] = query.mock.calls.find(([s]) => s.includes('jsonb_to_recordset'))!;
    expect(sql).toContain(fragment);
    expect(sql).not.toContain('automationTestCoverage');
    expect(sql).not.toMatch(/\btest_cases\b/);
    expect(params).toEqual([1, 14, JSON.stringify([1, 2, 3].map((id) => ({ id, projectId: 1 })))]);
    expect(projectCaseIds).toHaveBeenCalledWith(1, scope);
    expect(runnableDefinitions).toHaveBeenCalledWith([1, 2], scope);
    expect(result.data).toEqual([{ id: 2, refId: 'TC-2', title: 'Bad', reason: expect.any(String) }]);
    expect(result.meta.total).toBe(1);
  });

  it('returns an empty list once cases are corrected', async () => {
    const { svc } = service('manual', [1], [{ id: 1, refId: 'TC-1', title: 'Fixed', content: valid }]);
    const result = await svc.listInvalidGherkin(1, 14, new ReviewQueryDto());
    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
  });

  it('does not read definitions for a run without members', async () => {
    const { svc, runnableDefinitions } = service('manual', [], []);
    const result = await svc.listInvalidGherkin(1, 14, new ReviewQueryDto());
    expect(runnableDefinitions).not.toHaveBeenCalled();
    expect(result.meta.total).toBe(0);
  });

  it('rejects a run outside the project', async () => {
    const { svc } = service('', [], []);
    await expect(svc.listInvalidGherkin(1, 99, new ReviewQueryDto())).rejects.toThrow('Test run not found');
  });
});
