import { describe, expect, it } from 'vitest';
import {
  readInactivityDays,
  validateInactivityDaysInput,
} from './inactivity-days';

describe('inactivity-days helpers', () => {
  it('readInactivityDays falls back to 14', () => {
    expect(readInactivityDays(null)).toBe(14);
    expect(readInactivityDays({ inactivityDays: 0 })).toBe(14);
  });

  it('readInactivityDays reads valid payload values', () => {
    expect(readInactivityDays({ inactivityDays: 7 })).toBe(7);
    expect(readInactivityDays({ inactivityDays: '3' })).toBe(3);
  });

  it('validateInactivityDaysInput rejects invalid values', () => {
    expect(validateInactivityDaysInput('0')).toBe(
      'Inactivity days must be a whole number of at least 1.',
    );
    expect(validateInactivityDaysInput('')).toBe(
      'Inactivity days must be a whole number of at least 1.',
    );
  });

  it('validateInactivityDaysInput accepts valid values', () => {
    expect(validateInactivityDaysInput('1')).toBeNull();
    expect(validateInactivityDaysInput('14')).toBeNull();
  });
});
