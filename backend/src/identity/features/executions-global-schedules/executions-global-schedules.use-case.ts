import { Injectable } from '@nestjs/common';
import { ScheduledTaskExecution, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class ExecutionsGlobalSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { id: string }): Promise<ScheduledTaskExecution[]> {
    return this.scheduler.getExecutions(input.id);
  }
}
