import { describe, expect, it } from 'vitest';
import {
  normalizeAutomationHealthCheckPayload,
  parseInactivityDaysFromPayload,
  readInactivityDaysFromPayload,
  validateInactivityDaysInput,
} from './automation-health-check';

describe('automation-health-check shared helpers', () => {
  it('readInactivityDaysFromPayload falls back to 14 for invalid stored values', () => {
    expect(readInactivityDaysFromPayload(null)).toBe(14);
    expect(readInactivityDaysFromPayload({ inactivityDays: 0 })).toBe(14);
    expect(readInactivityDaysFromPayload({ inactivityDays: 'abc' })).toBe(14);
  });

  it('parseInactivityDaysFromPayload rejects invalid values', () => {
    expect(() => parseInactivityDaysFromPayload({ inactivityDays: 0 })).toThrow(
      'inactivityDays must be an integer >= 1',
    );
    expect(parseInactivityDaysFromPayload({ inactivityDays: 7 })).toBe(7);
  });

  it('normalizeAutomationHealthCheckPayload returns only inactivityDays', () => {
    expect(normalizeAutomationHealthCheckPayload({ inactivityDays: 3, extra: true })).toEqual({
      inactivityDays: 3,
    });
  });

  it('validateInactivityDaysInput validates form input', () => {
    expect(validateInactivityDaysInput('0')).toBe(
      'Inactivity days must be a whole number of at least 1.',
    );
    expect(validateInactivityDaysInput('14')).toBeNull();
  });
});
