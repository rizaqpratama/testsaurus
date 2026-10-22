import { describe, expect, it } from 'vitest';
import { readReviewQuery, reviewQueryString, REVIEW_PAGE_SIZE } from './review-query';

describe('review URL query', () => {
  it('fixes page size at 100 and reads supported shared filters', () => {
    expect(REVIEW_PAGE_SIZE).toBe(100);
    expect(readReviewQuery(new URLSearchParams())).toEqual({ page: 1, q: '' });
    expect(readReviewQuery(new URLSearchParams('page=2&limit=25&q=TC-10'))).toEqual({ page: 2, q: 'TC-10' });
  });

  it.each(['-1', '0', '1.5', '1e3', 'NaN', '1000001', '9007199254740993'])('safely normalizes invalid page %s', (page) => {
    expect(readReviewQuery(new URLSearchParams({ page })).page).toBe(1);
  });

  it.each(['0', '25', '50', '100', '101', '500', 'NaN'])('ignores legacy page-size parameter %s', (limit) => {
    expect(readReviewQuery(new URLSearchParams({ limit }))).toEqual({ page: 1, q: '' });
  });

  it('trims and bounds pasted query text', () => {
    expect(readReviewQuery(new URLSearchParams({ q: `  ${'a'.repeat(201)}  ` })).q).toBe('a'.repeat(200));
  });

  it('preserves unrelated parameters and encodes search values', () => {
    const result = reviewQueryString('executionId=99&q=old&page=4&limit=50', { page: 2, q: 'case & outline' });
    expect(result).toBe('?executionId=99&q=case+%26+outline&page=2');
  });

  it('omits defaults and removes stale filter values', () => {
    expect(reviewQueryString('q=old&page=4&limit=25', { page: 1, q: '' })).toBe('');
  });
});
