import { Injectable } from '@nestjs/common';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { UpdateScheduleDto } from '../../../platform/public/update-schedule.dto';

@Injectable()
export class UpdateGlobalSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { id: string; dto: UpdateScheduleDto }): Promise<ScheduledTaskRecord> {
    return this.scheduler.update(input.id, input.dto);
  }
}
