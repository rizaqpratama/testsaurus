import { Injectable } from '@nestjs/common';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class ListProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number }): Promise<ScheduledTaskRecord[]> {
    return this.scheduler.list({ projectId: input.projectId });
  }
}
