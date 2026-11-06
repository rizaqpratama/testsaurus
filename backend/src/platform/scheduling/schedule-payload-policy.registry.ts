import { Injectable } from '@nestjs/common';
import { SchedulePayloadPolicy } from '../public/schedule-payload-policy';

@Injectable()
export class SchedulePayloadPolicyRegistry {
  private readonly policies: SchedulePayloadPolicy[] = [];

  register(policy: SchedulePayloadPolicy): void {
    this.policies.push(policy);
  }

  get(jobType: string): SchedulePayloadPolicy | undefined {
    return this.policies.find((policy) => policy.supports(jobType));
  }

  normalize(jobType: string, payload: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
    const policy = this.get(jobType);
    return policy ? policy.normalize(payload) : payload ?? null;
  }
}
