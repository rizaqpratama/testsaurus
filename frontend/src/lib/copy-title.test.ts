import { describe, it, expect } from 'vitest';
import { MAX_COPY_SUFFIX, nextCopyTitle, stripCopySuffix } from './copy-title';

describe('stripCopySuffix', () => {
  it('drops a trailing numeric suffix', () => {
    expect(stripCopySuffix('Login flow (3)')).toBe('Login flow');
  });

  it('leaves a plain title alone', () => {
    expect(stripCopySuffix('Login flow')).toBe('Login flow');
  });

  it('only strips the last suffix', () => {
    expect(stripCopySuffix('Login (2) flow (3)')).toBe('Login (2) flow');
  });

  it('ignores parenthesised text that is not a number', () => {
    expect(stripCopySuffix('Login flow (copy)')).toBe('Login flow (copy)');
  });
});

describe('nextCopyTitle', () => {
  it('proposes (1) when nothing is taken', () => {
    expect(nextCopyTitle('Login flow', new Set())).toBe('Login flow (1)');
  });

  it('does not stack suffixes when copying a copy', () => {
    expect(nextCopyTitle('Login flow (1)', new Set(['Login flow (1)']))).toBe('Login flow (2)');
  });

  it('fills the lowest free gap rather than appending', () => {
    const taken = new Set(['Login flow (1)', 'Login flow (3)']);
    expect(nextCopyTitle('Login flow', taken)).toBe('Login flow (2)');
  });

  it('compares case- and whitespace-insensitively', () => {
    expect(nextCopyTitle('Login flow', new Set(['  LOGIN FLOW (1)  ']))).toBe('Login flow (2)');
  });

  it('trims the source title', () => {
    expect(nextCopyTitle('  Login flow  ', new Set())).toBe('Login flow (1)');
  });

  it('falls back to (copy) once the probe limit is exhausted', () => {
    const taken = new Set(
      Array.from({ length: MAX_COPY_SUFFIX }, (_, i) => `Login flow (${i + 1})`),
    );
    expect(nextCopyTitle('Login flow', taken)).toBe('Login flow (copy)');
  });
});
