import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { validateAndNormalizeSchedulePayload } from './schedule-payload.validation';

describe('validateAndNormalizeSchedulePayload', () => {
  it('defaults hung build cleanup to 24 hours and accepts a configured threshold', () => {
    expect(validateAndNormalizeSchedulePayload('hung-build-cleanup', null)).toEqual({ maxAgeHours: 24 });
    expect(validateAndNormalizeSchedulePayload('hung-build-cleanup', { maxAgeHours: 48 }))
      .toEqual({ maxAgeHours: 48 });
  });

  it.each([0, -1, 1.5, '24', null, true, 8761, Number.MAX_VALUE])(
    'rejects invalid cleanup threshold %s', (maxAgeHours) => {
      expect(() => validateAndNormalizeSchedulePayload('hung-build-cleanup', { maxAgeHours }))
        .toThrow(BadRequestException);
    },
  );

  it('passes through unrelated job payloads', () => {
    const payload = { policyId: 'abc' };
    expect(validateAndNormalizeSchedulePayload('test-run-archival', payload)).toEqual(payload);
  });

  it('normalizes automation health check payloads', () => {
    expect(
      validateAndNormalizeSchedulePayload('test-case-automation-health-check', { inactivityDays: 7 }),
    ).toEqual({ inactivityDays: 7 });
  });

  it('rejects invalid automation health check payloads', () => {
    expect(() =>
      validateAndNormalizeSchedulePayload('test-case-automation-health-check', { inactivityDays: 0 }),
    ).toThrow(BadRequestException);
  });

  it('normalizes github test run dispatch payloads', () => {
    expect(
      validateAndNormalizeSchedulePayload('github-test-run-dispatch', {
        projectId: 1,
        testRunId: 2,
        actorUserId: 3,
      }),
    ).toEqual({ projectId: 1, testRunId: 2, actorUserId: 3 });
  });

  it('rejects invalid github test run dispatch payloads', () => {
    expect(() =>
      validateAndNormalizeSchedulePayload('github-test-run-dispatch', { projectId: 1 }),
    ).toThrow(BadRequestException);
  });
});
