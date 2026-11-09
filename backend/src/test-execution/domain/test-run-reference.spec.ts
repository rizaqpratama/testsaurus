import { describe, expect, it } from 'vitest';
import {
  buildRowTcRefId,
  InvalidTestCaseReferenceError,
  normalizeSourceRefId,
  normalizeTcRefId,
  parseOutlineRowRef,
  parseTcRefId,
} from './test-run-reference';

describe('test-run references', () => {
  it('normalizes source and pipeline references', () => {
    expect(normalizeSourceRefId(' @POC-10 ')).toBe('POC-10');
    expect(normalizeSourceRefId('  ')).toBeNull();
    expect(normalizeTcRefId('@POC-10#2')).toBe('POC-10#2');
  });

  it('builds and parses row identities', () => {
    expect(buildRowTcRefId('POC-10', 3)).toBe('POC-10#3');
    expect(buildRowTcRefId(null, 3)).toBeNull();
    expect(parseTcRefId('POC-10')).toEqual({ refId: 'POC-10', outlineIdx: null });
    expect(parseTcRefId('@POC-10#3')).toEqual({ refId: 'POC-10', outlineIdx: 3 });
    expect(parseOutlineRowRef('POC-10#3')).toEqual({ refId: 'POC-10', outlineIdx: 3 });
  });

  it.each(['REF #1', 'REF#-1', 'REF#1.5', '#1', 'REF#'])('rejects malformed tcRefId %s', (value) => {
    expect(() => normalizeTcRefId(value)).toThrow(InvalidTestCaseReferenceError);
  });

  it('requires an index for an outline row reference', () => {
    expect(() => parseOutlineRowRef('POC-10')).toThrow(InvalidTestCaseReferenceError);
  });

  it('rejects # in a source reference', () => {
    expect(() => normalizeSourceRefId('POC-10#2')).toThrow(InvalidTestCaseReferenceError);
  });
});
