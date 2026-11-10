import { describe, expect, it } from 'vitest';
import { getTestCaseSourceState, isDeleteConfirmed, requiredDeleteConfirmation } from './test-case-trash';

describe('requiredDeleteConfirmation', () => {
  it('asks for nothing when no selected case is referenced', () => {
    expect(requiredDeleteConfirmation(3, [])).toBeNull();
  });

  it('asks for the refId when a single case is selected', () => {
    expect(requiredDeleteConfirmation(1, [{ refId: 'TC-42' }])).toEqual({ value: 'TC-42', kind: 'ref-id' });
  });

  it('asks for the number of referenced cases on a bulk delete, not the selection size', () => {
    expect(requiredDeleteConfirmation(30, [{ refId: 'TC-1' }, { refId: 'TC-2' }])).toEqual({ value: '2', kind: 'count' });
  });
});

describe('isDeleteConfirmed', () => {
  it('passes when nothing is required', () => {
    expect(isDeleteConfirmed(null, undefined)).toBe(true);
  });

  it('ignores case and surrounding whitespace but not content', () => {
    expect(isDeleteConfirmed('TC-42', ' tc-42 ')).toBe(true);
    expect(isDeleteConfirmed('TC-42', 'TC-4')).toBe(false);
    expect(isDeleteConfirmed('TC-42', '')).toBe(false);
    expect(isDeleteConfirmed('TC-42', undefined)).toBe(false);
  });
});

describe('getTestCaseSourceState', () => {
  it('is live while the source case is intact', () => {
    expect(getTestCaseSourceState({ testCaseId: 5, sourceDeletedAt: null })).toBe('live');
    expect(getTestCaseSourceState({ testCaseId: 5 })).toBe('live');
  });

  it('is trashed once the case is deleted but still linked', () => {
    expect(getTestCaseSourceState({ testCaseId: 5, sourceDeletedAt: '2026-11-09T00:00:00Z' })).toBe('trashed');
  });

  it('is purged once the link is gone', () => {
    expect(getTestCaseSourceState({ testCaseId: null, sourceDeletedAt: '2026-11-09T00:00:00Z' })).toBe('purged');
  });
});
