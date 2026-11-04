import { Injectable, Logger } from '@nestjs/common';
import { TaskExecutor, type ExecutionContext } from '../scheduler/task-executor.interface';
import { CatalogMaintenanceFacade } from '../test-management/public/catalog-maintenance.facade';
import { AUTOMATION_HEALTH_CHECK_JOB_TYPE } from './automation-health-check.constants';

@Injectable()
export class AutomationHealthCheckExecutor implements TaskExecutor {
  readonly type = AUTOMATION_HEALTH_CHECK_JOB_TYPE;
  private readonly logger = new Logger(AutomationHealthCheckExecutor.name);

  constructor(private readonly service: CatalogMaintenanceFacade) {}

  async execute(payload: unknown, context: ExecutionContext) {
    const inactivityDays = this.service.parseInactivityDays(payload);
    this.logger.log(
      `[${context.executionId}] Running automation health check (inactivityDays=${inactivityDays})`,
    );
    return this.service.run(inactivityDays);
  }
}
