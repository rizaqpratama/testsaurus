import { describe, expect, it } from 'vitest';
import {
  collectDuplicateTcRefIds,
  matchIngestResult,
  tryNormalizeTcRefId,
  type IngestMatchableItem,
} from './test-run-ingest-match';

const child = (
  id: number,
  tcRefId: string,
  title: string,
  testCaseId = 5,
): IngestMatchableItem => ({
  id,
  tcRefId,
  testCaseId,
  snapshotTitle: title,
});

const outlineChildren: IngestMatchableItem[] = [
  child(11, 'POC-3#0', 'feed apple'),
  child(12, 'POC-3#1', 'feed banana'),
  child(13, 'POC-3#2', 'feed cherry'),
];

describe('tryNormalizeTcRefId', () => {
  it('strips @ and returns a canonical row token', () => {
    expect(tryNormalizeTcRefId('@POC-3#0')).toBe('POC-3#0');
  });

  it('returns null for missing or malformed values instead of throwing', () => {
    expect(tryNormalizeTcRefId(undefined)).toBeNull();
    expect(tryNormalizeTcRefId('  ')).toBeNull();
    expect(tryNormalizeTcRefId('POC-3#bad')).toBeNull();
    expect(tryNormalizeTcRefId('POC-3#1.5')).toBeNull();
  });
});

describe('matchIngestResult', () => {
  it('matches a valid tcRefId to the exact selected child', () => {
    const match = matchIngestResult(
      { tcRefId: '@POC-3#0', title: 'feed cherry' },
      outlineChildren,
      new Set(),
    );
    expect(match).toEqual({ item: outlineChildren[0], reason: 'matched' });
  });

  it('treats a well-formed index with no selected child as unmatched, not a sibling title hit', () => {
    const selected = [outlineChildren[1], outlineChildren[2]];
    const match = matchIngestResult(
      { tcRefId: '@POC-3#0', title: 'feed banana' },
      selected,
      new Set(),
    );
    expect(match).toEqual({ item: null, reason: 'index_mismatch' });
  });

  it('does not title-match a sibling when feature-file and Testsaurus _idx disagree', () => {
    const match = matchIngestResult(
      { tcRefId: '@POC-3#0', title: 'feed cherry' },
      outlineChildren,
      new Set(),
    );
    expect(match.item?.tcRefId).toBe('POC-3#0');
    expect(match.item?.snapshotTitle).toBe('feed apple');
  });

  it('falls through from a missing tcRefId to a unique title', () => {
    const match = matchIngestResult(
      { title: 'feed banana' },
      outlineChildren,
      new Set(),
    );
    expect(match).toEqual({ item: outlineChildren[1], reason: 'matched' });
  });

  it('falls through from a malformed tcRefId to a unique title', () => {
    const match = matchIngestResult(
      { tcRefId: 'POC-3#bad', title: 'feed banana' },
      outlineChildren,
      new Set(),
    );
    expect(match).toEqual({ item: outlineChildren[1], reason: 'matched' });
  });

  it('falls through from a foreign tcRefId to unique testCaseId then title', () => {
    const login = child(20, 'LOGIN', 'Login works', 9);
    const match = matchIngestResult(
      { tcRefId: '@OTHER-9#0', testCaseId: 9, title: 'feed apple' },
      [...outlineChildren, login],
      new Set(),
    );
    expect(match).toEqual({ item: login, reason: 'matched' });
  });

  it('falls through from a duplicate tcRefId and uses unique title among remaining candidates', () => {
    const duplicates = collectDuplicateTcRefIds([
      { tcRefId: '@POC-3#1', title: 'feed banana' },
      { tcRefId: '@POC-3#1', title: 'also banana' },
    ]);
    const match = matchIngestResult(
      { tcRefId: '@POC-3#1', title: 'feed banana' },
      outlineChildren,
      duplicates,
    );
    expect(match).toEqual({ item: outlineChildren[1], reason: 'matched' });
  });

  it('treats a duplicate well-formed index with no selected child as index_mismatch', () => {
    const selected = [outlineChildren[1]];
    const duplicates = collectDuplicateTcRefIds([
      { tcRefId: '@POC-3#0', title: 'feed banana' },
      { tcRefId: '@POC-3#0', title: 'also apple' },
    ]);
    const match = matchIngestResult(
      { tcRefId: '@POC-3#0', title: 'feed banana' },
      selected,
      duplicates,
    );
    expect(match).toEqual({ item: null, reason: 'index_mismatch' });
  });

  it('uses testCaseId only when it identifies one leaf', () => {
    const login = child(20, 'LOGIN', 'Login works', 9);
    expect(matchIngestResult(
      { testCaseId: 9 },
      [...outlineChildren, login],
      new Set(),
    )).toEqual({ item: login, reason: 'matched' });

    expect(matchIngestResult(
      { testCaseId: 5, title: 'feed cherry' },
      outlineChildren,
      new Set(),
    )).toEqual({ item: outlineChildren[2], reason: 'matched' });
  });

  it('leaves ambiguous or unresolved results unmatched', () => {
    const twins = [
      child(11, 'POC-3#0', 'feed fruit'),
      child(12, 'POC-3#1', 'feed fruit'),
    ];
    expect(matchIngestResult(
      { title: 'feed fruit' },
      twins,
      new Set(),
    )).toEqual({ item: null, reason: 'ambiguous' });

    expect(matchIngestResult(
      { title: 'missing' },
      outlineChildren,
      new Set(),
    )).toEqual({ item: null, reason: 'unmatched' });
  });

  it('never matches a structural outline parent even when it is in the candidate list', () => {
    const parent = {
      id: 10,
      tcRefId: null,
      testCaseId: 5,
      snapshotTitle: 'feed <fruit>',
    };
    const match = matchIngestResult(
      { tcRefId: '@POC-3#0', title: 'feed <fruit>' },
      [parent, ...outlineChildren],
      new Set(),
    );
    expect(match.item?.tcRefId).toBe('POC-3#0');
    expect(match.item?.id).toBe(11);
  });
});
