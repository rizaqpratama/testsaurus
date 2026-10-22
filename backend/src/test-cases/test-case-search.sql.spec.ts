import { describe, it, expect } from 'vitest';
import { buildSearchSql, buildTestCaseFilterPredicates } from './test-case-search.sql';

describe('shared test case filter predicates', () => {
  it('does not narrow or bind empty filter groups', () => {
    const bind = vi.fn();
    expect(buildTestCaseFilterPredicates({ status: [], priority: [], automationTestCoverage: [], tags: [], metadata: [] }, bind)).toEqual([]);
    expect(bind).not.toHaveBeenCalled();
  });

  it('keeps existing project search filters in both count and page queries', () => {
    const { countSql, pageSql, params } = buildSearchSql({ projectId: 1, status: ['active'], priority: ['high'],
      automationTestCoverage: ['auto'], tags: ['SMOKE'], metadata: [{ key: 'area', value: 'checkout' }], isEmbedded: false });
    expect(params).toEqual([1, false, ['active'], ['high'], ['auto'], ['smoke'], 'area', '%checkout%']);
    for (const sql of [countSql, pageSql]) {
      expect(sql).toContain('tc."isEmbedded" = $2');
      expect(sql).toContain('tc."status" = ANY($3::text[])');
      expect(sql).toContain('tc."priority" = ANY($4::text[])');
      expect(sql).toContain('tc."automationTestCoverage" = ANY($5::text[])');
      expect(sql).toContain('LOWER(ft."name") = ANY($6::text[])');
      expect(sql).toContain('fm."key" = $7');
      expect(sql).toContain('fm."value" ILIKE $8');
    }
  });
});

/** The ORDER BY line only, whitespace-normalised. */
function orderByOf(sql: string): string {
  const match = sql.match(/ORDER BY ([\s\S]*?)\n\s*LIMIT/);
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

describe('buildSearchSql ordering', () => {
  it('defaults to the legacy relevance/updatedAt order', () => {
    const { pageSql } = buildSearchSql({ projectId: 1 });
    expect(orderByOf(pageSql)).toBe('score DESC, tc."updatedAt" DESC, tc."id" DESC');
  });

  it('orders by sequence with a stable id tiebreak', () => {
    const { pageSql } = buildSearchSql({ projectId: 1, sortBy: 'sequence' });
    expect(orderByOf(pageSql)).toBe('tc."sequence" ASC, tc."id" ASC');
  });

  it('orders titles case-insensitively', () => {
    const { pageSql } = buildSearchSql({ projectId: 1, sortBy: 'title', sortDir: 'desc' });
    expect(orderByOf(pageSql)).toBe('LOWER(tc."title") DESC, tc."id" ASC');
  });

  it('ranks priority by domain order, not alphabetically', () => {
    const { pageSql } = buildSearchSql({ projectId: 1, sortBy: 'priority' });
    const orderBy = orderByOf(pageSql);
    // low < medium < high < critical — alphabetical would put critical first.
    expect(orderBy).toContain(`CASE tc."priority" WHEN 'low' THEN 0 WHEN 'medium' THEN 1 WHEN 'high' THEN 2 WHEN 'critical' THEN 3 ELSE 4 END ASC`);
    expect(orderBy).toContain('tc."id" ASC');
  });

  it('ranks status and coverage by their domain orders', () => {
    const status = orderByOf(buildSearchSql({ projectId: 1, sortBy: 'status' }).pageSql);
    expect(status).toContain(`CASE tc."status" WHEN 'draft' THEN 0 WHEN 'active' THEN 1 WHEN 'deprecated' THEN 2 ELSE 3 END`);

    const coverage = orderByOf(buildSearchSql({ projectId: 1, sortBy: 'coverage' }).pageSql);
    expect(coverage).toContain(`CASE tc."automationTestCoverage" WHEN 'manual' THEN 0 WHEN 'auto' THEN 1 WHEN 'modified' THEN 2 WHEN 'stale' THEN 3 WHEN 'skipped' THEN 4 WHEN 'other' THEN 5 ELSE 6 END`);
  });

  it('lets an explicit sort override relevance even with a query', () => {
    const { pageSql } = buildSearchSql({ projectId: 1, q: 'login', sortBy: 'title' });
    expect(orderByOf(pageSql)).toBe('LOWER(tc."title") ASC, tc."id" ASC');
  });

  it('keeps relevance ordering for a query without an explicit sort', () => {
    const { pageSql } = buildSearchSql({ projectId: 1, q: 'login' });
    expect(orderByOf(pageSql)).toBe('score DESC, tc."updatedAt" DESC, tc."id" DESC');
  });
});
