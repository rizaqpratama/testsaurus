import { BadRequestException, Injectable } from '@nestjs/common';
import { isGithubTestRunDispatchJobType, normalizeGithubTestRunDispatchPayload } from '@testsaurus/shared';
import { SCHEDULE_PAYLOAD_POLICY, SchedulePayloadPolicy } from '../../platform/public/schedule-payload-policy';

@Injectable()
export class GithubDispatchSchedulePayloadPolicy implements SchedulePayloadPolicy {
  readonly [SCHEDULE_PAYLOAD_POLICY] = true as const;
  readonly normalizeOnUnchangedUpdate = true;

  supports(jobType: string): boolean { return isGithubTestRunDispatchJobType(jobType); }

  normalize(payload: Record<string, unknown> | null | undefined): Record<string, unknown> {
    try { return normalizeGithubTestRunDispatchPayload(payload); }
    catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'payload must include projectId, testRunId, and actorUserId');
    }
  }

  prepareUpdate(previous: Record<string, unknown> | null, patch: Record<string, unknown>): Record<string, unknown> {
    const merged = { ...(previous ?? {}), ...patch };
    if (previous) {
      merged.projectId = previous.projectId;
      merged.testRunId = previous.testRunId;
    }
    return merged;
  }
}
