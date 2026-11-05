import { Injectable } from '@nestjs/common';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class CreateProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number; dto: CreateScheduleDto }): Promise<ScheduledTaskRecord> {
    return this.scheduler.create({ ...input.dto, projectId: input.projectId });
  }
}
