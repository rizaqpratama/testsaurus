import { Injectable } from '@nestjs/common';
import type { AutomationFailureRate } from '@testsaurus/shared';
import { AutomationFailureRateQuality } from '../../domain/automation-failure-rate-quality';

@Injectable()
export class GetAutomationFailureRateUseCase {
  constructor(private readonly quality: AutomationFailureRateQuality) {}

  execute(input: { projectId: number }): Promise<AutomationFailureRate> {
    return this.quality.quality(input.projectId);
  }
}
