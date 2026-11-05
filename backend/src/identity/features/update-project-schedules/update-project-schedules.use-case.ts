import { Injectable } from '@nestjs/common';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { UpdateScheduleDto } from '../../../platform/public/update-schedule.dto';

@Injectable()
export class UpdateProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number; id: string; dto: UpdateScheduleDto }): Promise<ScheduledTaskRecord> {
    return this.scheduler.update(input.id, input.dto);
  }
}
