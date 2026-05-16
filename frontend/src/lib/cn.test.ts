import { describe, expect, it } from 'vitest';

import { cn } from './cn';

describe('cn', () => {
  it('merges tailwind classes and keeps the last conflicting class', () => {
    expect(cn('px-2 py-1', 'px-4', 'text-sm')).toBe('py-1 px-4 text-sm');
  });

  it('filters out falsy values and supports conditional classes', () => {
    expect(cn('base', false && 'hidden', undefined, null, 'active')).toBe(
      'base active',
    );
  });
});
