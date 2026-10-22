import { describe, expect, it } from 'vitest';
import { readReviewQuery, reviewQueryString, REVIEW_PAGE_SIZE } from './review-query';
import { EMPTY_FILTER } from '@/components/test-cases/hooks/useTestCaseFilter';

describe('review URL query', () => {
  it('fixes page size at 100 and reads supported shared filters', () => {
    expect(REVIEW_PAGE_SIZE).toBe(100);
    expect(readReviewQuery(new URLSearchParams())).toEqual({ ...EMPTY_FILTER, page: 1 });
    expect(readReviewQuery(new URLSearchParams('page=2&limit=25&q=TC-10'))).toEqual({ ...EMPTY_FILTER, page: 2, q: 'TC-10' });
  });

  it.each(['-1', '0', '1.5', '1e3', 'NaN', '1000001', '9007199254740993'])('safely normalizes invalid page %s', (page) => {
    expect(readReviewQuery(new URLSearchParams({ page })).page).toBe(1);
  });

  it.each(['0', '25', '50', '100', '101', '500', 'NaN'])('ignores legacy page-size parameter %s', (limit) => {
    expect(readReviewQuery(new URLSearchParams({ limit }))).toEqual({ ...EMPTY_FILTER, page: 1 });
  });

  it('trims and bounds pasted query text', () => {
    expect(readReviewQuery(new URLSearchParams({ q: `  ${'a'.repeat(201)}  ` })).q).toBe('a'.repeat(200));
  });

  it('preserves unrelated parameters and encodes search values', () => {
    const result = reviewQueryString('executionId=99&q=old&page=4&limit=50', { ...EMPTY_FILTER, page: 2, q: 'case & outline' });
    expect(result).toBe('?executionId=99&q=case+%26+outline&page=2');
  });

  it('omits defaults and removes stale filter values', () => {
    expect(reviewQueryString('q=old&page=4&limit=25&status=active&priority=high&automationTestCoverage=stale&tags=smoke&metadata=[]', { ...EMPTY_FILTER, page: 1 })).toBe('');
  });

  it('round-trips every shared filter with repeated values and escaped metadata', () => {
    const query = { page: 2, q: 'TC-1', status: ['active', 'draft'], priority: ['high'], coverage: ['stale', 'manual'],
      tags: ['smoke & login', 'regression'], metadata: [{ key: 'area', value: 'checkout & payment' }] };
    const serialized = reviewQueryString('executionId=99', query);
    expect(readReviewQuery(new URLSearchParams(serialized))).toEqual(query);
    expect(serialized).toContain('executionId=99');
    expect(serialized).not.toContain('limit=');
  });

  it('ignores malformed metadata and unknown enum values from pasted links', () => {
    expect(readReviewQuery(new URLSearchParams('status=unknown&status=active&priority=urgent&automationTestCoverage=invalid&metadata=oops&metadata=%5Bnull,2,%7B%22key%22:%22x%22%7D%5D')))
      .toEqual({ ...EMPTY_FILTER, page: 1, status: ['active'] });
  });
});
