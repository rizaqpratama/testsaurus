import { describe, expect, it } from 'vitest';
import {
  compileGithubDispatchCronExpression,
  formatGithubDispatchScheduleRecurrence,
  normalizeGithubTestRunDispatchPayload,
  parseGithubTestRunDispatchPayload,
  validateGithubDispatchScheduleRecurrence,
} from './github-test-run-dispatch';

describe('github-test-run-dispatch', () => {
  it('compiles daily recurrence to cron', () => {
    expect(
      compileGithubDispatchCronExpression({
        frequency: 'daily',
        time: '09:00',
        timezone: 'Asia/Jakarta',
      }),
    ).toBe('0 9 * * *');
  });

  it('compiles weekly recurrence to cron', () => {
    expect(
      compileGithubDispatchCronExpression({
        frequency: 'weekly',
        weekday: 1,
        time: '09:30',
        timezone: 'UTC',
      }),
    ).toBe('30 9 * * 1');
  });

  it('compiles specific weekdays to cron', () => {
    expect(
      compileGithubDispatchCronExpression({
        frequency: 'specific_days',
        weekdays: [1, 3, 5],
        time: '14:15',
        timezone: 'UTC',
      }),
    ).toBe('15 14 * * 1,3,5');
  });

  it('validates payload shape', () => {
    expect(parseGithubTestRunDispatchPayload({ projectId: 1, testRunId: 2, actorUserId: 3 })).toEqual({
      projectId: 1,
      testRunId: 2,
      actorUserId: 3,
    });
  });

  it('normalizes payload for scheduler storage', () => {
    expect(normalizeGithubTestRunDispatchPayload({ projectId: '4', testRunId: '5', actorUserId: '6' })).toEqual({
      projectId: 4,
      testRunId: 5,
      actorUserId: 6,
    });
  });

  it('formats recurrence labels', () => {
    expect(
      formatGithubDispatchScheduleRecurrence({
        frequency: 'daily',
        time: '09:00',
        timezone: 'Asia/Jakarta',
      }),
    ).toBe('Daily · 09:00');
  });

  it('rejects invalid recurrence', () => {
    expect(() =>
      validateGithubDispatchScheduleRecurrence({
        frequency: 'weekly',
        time: '09:00',
        timezone: 'UTC',
      }),
    ).toThrow('weekday is required');
  });
});
