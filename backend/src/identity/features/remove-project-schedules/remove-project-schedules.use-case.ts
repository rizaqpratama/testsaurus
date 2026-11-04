import { Injectable } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class RemoveProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number; id: string }): Promise<{ deleted: true }> {
    return this.scheduler.remove(input.id);
  }
}
