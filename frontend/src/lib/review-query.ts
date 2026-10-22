import { TEST_CASE_STATUSES, TEST_CASE_PRIORITIES, TEST_CASE_AUTOMATION_COVERAGES } from '@testsaurus/shared';
import type { TestCaseFilterValue } from '@testsaurus/shared';

export const REVIEW_PAGE_SIZE = 100;

export interface ReviewListQuery extends TestCaseFilterValue {
  page: number;
}

function readMetadata(values: string[]): TestCaseFilterValue['metadata'] {
  return values.flatMap((value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      const entries: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      return entries.filter((entry): entry is { key: string; value: string } =>
        typeof entry === 'object' && entry !== null && 'key' in entry && typeof entry.key === 'string'
        && 'value' in entry && typeof entry.value === 'string');
    } catch { return []; }
  });
}

/** Keep shared review links within the backend's supported query bounds. */
export function readReviewQuery(params: Pick<URLSearchParams, 'get' | 'getAll'>): ReviewListQuery {
  const rawPage = params.get('page') ?? '1';
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    page: Number.isSafeInteger(page) && page >= 1 && page <= 1000000 ? page : 1,
    q: (params.get('q') ?? '').trim().slice(0, 200),
    status: params.getAll('status').filter((value) => TEST_CASE_STATUSES.some((option) => option === value)),
    priority: params.getAll('priority').filter((value) => TEST_CASE_PRIORITIES.some((option) => option === value)),
    coverage: params.getAll('automationTestCoverage').filter((value) => TEST_CASE_AUTOMATION_COVERAGES.some((option) => option === value)),
    tags: params.getAll('tags').filter(Boolean),
    metadata: readMetadata(params.getAll('metadata')),
  };
}

/** Preserve unrelated parameters (notably historical execution selection). */
export function reviewQueryString(current: string, query: ReviewListQuery): string {
  const params = new URLSearchParams(current);
  for (const key of ['q', 'page', 'limit', 'status', 'priority', 'automationTestCoverage', 'tags', 'metadata']) params.delete(key);
  if (query.q) params.set('q', query.q);
  if (query.page !== 1) params.set('page', String(query.page));
  for (const key of ['status', 'priority', 'tags'] as const) {
    query[key].forEach((value) => params.append(key, value));
  }
  query.coverage.forEach((value) => params.append('automationTestCoverage', value));
  if (query.metadata.length) params.set('metadata', JSON.stringify(query.metadata));
  const value = params.toString();
  return value ? `?${value}` : '';
}
