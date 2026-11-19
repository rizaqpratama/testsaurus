import { Injectable } from '@nestjs/common';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class ListGlobalSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: {  }): Promise<ScheduledTaskRecord[]> {
    return this.scheduler.list();
  }
}
