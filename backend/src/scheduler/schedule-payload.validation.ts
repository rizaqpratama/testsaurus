import { BadRequestException } from '@nestjs/common';
import {
  isAutomationHealthCheckJobType,
  normalizeAutomationHealthCheckPayload,
} from '@testsaurus/shared';

export function validateAndNormalizeSchedulePayload(
  jobType: string,
  payload: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!isAutomationHealthCheckJobType(jobType)) {
    return payload ?? null;
  }
  try {
    return normalizeAutomationHealthCheckPayload(payload);
  } catch {
    throw new BadRequestException('inactivityDays must be an integer >= 1');
  }
}
