import { BadRequestException, Injectable } from '@nestjs/common';
import { isAutomationHealthCheckJobType, normalizeAutomationHealthCheckPayload } from '@testsaurus/shared';
import { SCHEDULE_PAYLOAD_POLICY, SchedulePayloadPolicy } from '../../platform/public/schedule-payload-policy';

@Injectable()
export class AutomationHealthSchedulePayloadPolicy implements SchedulePayloadPolicy {
  readonly [SCHEDULE_PAYLOAD_POLICY] = true as const;
  readonly normalizeOnUnchangedUpdate = true;

  supports(jobType: string): boolean { return isAutomationHealthCheckJobType(jobType); }

  normalize(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    try { return normalizeAutomationHealthCheckPayload(payload); }
    catch { throw new BadRequestException('inactivityDays must be an integer >= 1'); }
  }
}
