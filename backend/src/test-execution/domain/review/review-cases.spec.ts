import { createCatalogReviewDependencies } from '../../../../test/fixtures/catalog-review.fixture';
import { ReviewCases } from './review-cases';
import { ReviewQueryDto } from './review-query.dto';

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
    const service = new ReviewCases({ transaction } as any, ...createCatalogReviewDependencies({ query } as any, { current: () => ({}), within: (_scope, operation) => operation() } as any));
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
