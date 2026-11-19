import { BadRequestException, Injectable } from '@nestjs/common';
import { isHungBuildCleanupJobType, parseHungBuildCleanupPayload } from '@testsaurus/shared';
import { SCHEDULE_PAYLOAD_POLICY, SchedulePayloadPolicy } from '../../platform/public/schedule-payload-policy';

@Injectable()
export class HungBuildCleanupSchedulePayloadPolicy implements SchedulePayloadPolicy {
  readonly [SCHEDULE_PAYLOAD_POLICY] = true as const;

  supports(jobType: string): boolean { return isHungBuildCleanupJobType(jobType); }

  normalize(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    try { return parseHungBuildCleanupPayload(payload); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Invalid cleanup payload'); }
  }
}
