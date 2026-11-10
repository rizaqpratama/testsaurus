import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ScheduledTaskRecord, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { UpdateScheduleDto } from '../../../platform/public/update-schedule.dto';

@Injectable()
export class UpdateProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  async execute(input: { projectId: number; id: string; dto: UpdateScheduleDto }): Promise<ScheduledTaskRecord> {
    const schedules = await this.scheduler.list({ projectId: input.projectId });
    if (!schedules.some(schedule => schedule.id === input.id)) {
      throw new NotFoundException('Schedule not found in this project');
    }
    if (input.dto.projectId !== undefined && input.dto.projectId !== input.projectId) {
      throw new BadRequestException('Schedule must belong to the route project');
    }
    if (input.dto.payload?.projectId !== undefined && input.dto.payload.projectId !== input.projectId) {
      throw new BadRequestException('Schedule payload must belong to the route project');
    }
    return this.scheduler.update(input.id, { ...input.dto, projectId: input.projectId });
  }
}
