import { BadRequestException } from '@nestjs/common';
import {
  isAutomationHealthCheckJobType,
  isGithubTestRunDispatchJobType,
  normalizeAutomationHealthCheckPayload,
  normalizeGithubTestRunDispatchPayload,
} from '@testsaurus/shared';

export function validateAndNormalizeSchedulePayload(
  jobType: string,
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (isAutomationHealthCheckJobType(jobType)) {
    try {
      return normalizeAutomationHealthCheckPayload(payload);
    } catch {
      throw new BadRequestException('inactivityDays must be an integer >= 1');
    }
  }
  if (isGithubTestRunDispatchJobType(jobType)) {
    try {
      return normalizeGithubTestRunDispatchPayload(payload);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'payload must include projectId, testRunId, and actorUserId',
      );
    }
  }
  return payload ?? null;
}
