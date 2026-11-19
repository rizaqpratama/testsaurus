import { BadRequestException, Injectable } from '@nestjs/common';
import { isGithubBuildReconcileJobType, parseGithubBuildReconcilePayload } from '@testsaurus/shared';
import { SCHEDULE_PAYLOAD_POLICY, SchedulePayloadPolicy } from '../../platform/public/schedule-payload-policy';

@Injectable()
export class GithubBuildReconcileSchedulePayloadPolicy implements SchedulePayloadPolicy {
  readonly [SCHEDULE_PAYLOAD_POLICY] = true as const;

  supports(jobType: string): boolean { return isGithubBuildReconcileJobType(jobType); }

  normalize(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    try { return parseGithubBuildReconcilePayload(payload); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Invalid reconcile payload'); }
  }
}
