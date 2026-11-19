import { Injectable } from '@nestjs/common';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class CreateGlobalSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { dto: CreateScheduleDto }): Promise<ScheduledTaskRecord> {
    return this.scheduler.create(input.dto);
  }
}
