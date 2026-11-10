import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateScheduleDto } from '../../../platform/public/create-schedule.dto';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class CreateProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  execute(input: { projectId: number; dto: CreateScheduleDto }): Promise<ScheduledTaskRecord> {
    if (input.dto.projectId !== undefined && input.dto.projectId !== input.projectId) {
      throw new BadRequestException('Schedule must belong to the route project');
    }
    if (input.dto.payload?.projectId !== undefined && input.dto.payload.projectId !== input.projectId) {
      throw new BadRequestException('Schedule payload must belong to the route project');
    }
    return this.scheduler.create({ ...input.dto, projectId: input.projectId });
  }
}
