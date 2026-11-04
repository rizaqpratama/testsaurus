import { Injectable } from '@nestjs/common';
import { ScheduledTaskExecution, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class ExecutionsProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number; id: string }): Promise<ScheduledTaskExecution[]> {
    return this.scheduler.getExecutions(input.id);
  }
}
