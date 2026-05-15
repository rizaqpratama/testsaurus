import { describe, it, expect } from 'vitest';
import { parseTestCaseIdFromPath, formatRelativeTime } from './utils';

describe('parseTestCaseIdFromPath', () => {
  it('extracts test case id from path', () => {
    expect(parseTestCaseIdFromPath('/projects/1/test-cases/42')).toBe(42);
    expect(parseTestCaseIdFromPath('/projects/1/test-cases/7/edit')).toBe(7);
  });

  it('returns undefined when no match', () => {
    expect(parseTestCaseIdFromPath('/projects/1/folders')).toBeUndefined();
    expect(parseTestCaseIdFromPath('')).toBeUndefined();
  });

  it('handles trailing slash', () => {
    expect(parseTestCaseIdFromPath('/projects/1/test-cases/99/')).toBe(99);
  });

  it('handles path with query string', () => {
    expect(parseTestCaseIdFromPath('/projects/1/test-cases/123?tab=edit')).toBe(123);
  });
});

describe('formatRelativeTime', () => {
  it('returns "just now" for < 1 minute ago', () => {
    const iso = new Date(Date.now() - 30_000).toISOString();
    expect(formatRelativeTime(iso)).toBe('just now');
  });

  it('returns minutes for < 1 hour ago', () => {
    const iso = new Date(Date.now() - 45 * 60_000).toISOString();
    expect(formatRelativeTime(iso)).toBe('45m ago');
  });

  it('returns hours for < 1 day ago', () => {
    const iso = new Date(Date.now() - 5 * 60 * 60_000).toISOString();
    expect(formatRelativeTime(iso)).toBe('5h ago');
  });

  it('returns days for >= 1 day ago', () => {
    const iso = new Date(Date.now() - 3 * 24 * 60 * 60_000).toISOString();
    expect(formatRelativeTime(iso)).toBe('3d ago');
  });
});
