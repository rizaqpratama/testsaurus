import { Injectable } from '@nestjs/common';
import type { CalculationBounds, ErrorRateHistory } from '@testsaurus/shared';
import { GetAutomationFailureRateHistoryUseCase } from '../features/get-automation-failure-rate-history/get-automation-failure-rate-history.use-case';

/** Saved automation error-rate history, for consumers outside Test Execution such as dashboards. */
@Injectable()
export class AutomationErrorRateFacade {
  constructor(private readonly history: GetAutomationFailureRateHistoryUseCase) {}

  errorRateHistory(projectId: number, period: CalculationBounds): Promise<ErrorRateHistory> {
    return this.history.execute({ projectId, period });
  }
}
