import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor, type ExecutionContext } from '../../../platform/public/task-executor.interface';
import { CalculateAutomationFailureRatesUseCase } from './calculate-automation-failure-rates.use-case';

/** Scheduler trigger for the daily failure-rate refresh. */
@Injectable()
export class CalculateAutomationFailureRatesExecutor implements TaskExecutor {
  readonly type = 'project-automation-failure-rate';
  private readonly logger = new Logger(CalculateAutomationFailureRatesExecutor.name);
  constructor(private readonly calculation: CalculateAutomationFailureRatesUseCase) {}
  async execute(_payload: unknown, context: ExecutionContext) {
    this.logger.log(`[${context.executionId}] Calculating project automation failure rates`);
    return this.calculation.execute({});
  }
}
