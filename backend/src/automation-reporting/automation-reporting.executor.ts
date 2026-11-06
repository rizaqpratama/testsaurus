import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor, type ExecutionContext } from '../platform/public/task-executor.interface';
import { AutomationReportingService } from './automation-reporting.service';

@Injectable()
export class AutomationReportingExecutor implements TaskExecutor {
  readonly type = 'project-automation-failure-rate';
  private readonly logger = new Logger(AutomationReportingExecutor.name);
  constructor(private readonly service: AutomationReportingService) {}
  async execute(_payload: unknown, context: ExecutionContext) {
    this.logger.log(`[${context.executionId}] Calculating project automation failure rates`);
    return this.service.calculateAll();
  }
}
