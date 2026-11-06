import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { assertArchivalCriteria } from './test-run-archival-criteria';

describe('assertArchivalCriteria', () => {
  it('accepts a minimal policy', () => {
    expect(() => assertArchivalCriteria({ olderThanDays: 30 })).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects olderThanDays %s', (olderThanDays) => {
    expect(() => assertArchivalCriteria({ olderThanDays })).toThrow(BadRequestException);
  });

  it('requires statuses when a status mode is set', () => {
    expect(() => assertArchivalCriteria({ olderThanDays: 1, statusMode: 'in', statuses: [] })).toThrow('statuses must be provided');
    expect(() => assertArchivalCriteria({ olderThanDays: 1, statusMode: 'in', statuses: ['failed'] })).not.toThrow();
  });

  it('requires a pattern when a name mode is set and rejects invalid regular expressions', () => {
    expect(() => assertArchivalCriteria({ olderThanDays: 1, nameMode: 'matches' })).toThrow('namePattern must be provided');
    expect(() => assertArchivalCriteria({ olderThanDays: 1, namePattern: '[' })).toThrow('valid regular expression');
    expect(() => assertArchivalCriteria({ olderThanDays: 1, nameMode: 'matches', namePattern: 'nightly.*' })).not.toThrow();
  });
});
