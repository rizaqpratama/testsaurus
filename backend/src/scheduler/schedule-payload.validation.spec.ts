import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { validateAndNormalizeSchedulePayload } from './schedule-payload.validation';

describe('validateAndNormalizeSchedulePayload', () => {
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
