import { describe, expect, it } from 'vitest';
import { clampedOtherPage, measuredSectionEmpty, otherSectionEmpty } from './test-run-list-sections';

describe('test run list sections', () => {
  it('explains an empty measured section differently when filters are active', () => {
    expect(measuredSectionEmpty(false).description).toContain('Star an automated run');
    expect(measuredSectionEmpty(true).title).toBe('No measured test runs match these filters');
  });

  it('distinguishes no runs in the project from a filter that matches nothing', () => {
    expect(otherSectionEmpty(false, 0).title).toBe('No test runs yet');
    expect(otherSectionEmpty(true, 0).title).toBe('No test runs match these filters');
    expect(otherSectionEmpty(false, 2).title).toBe('No other test runs');
  });

  it('moves an empty Other page back onto the last page', () => {
    expect(clampedOtherPage(4, 2, 25)).toBe(2);
    expect(clampedOtherPage(1, 2, 25)).toBeNull();
    expect(clampedOtherPage(1, 0, 0)).toBeNull();
  });
});
