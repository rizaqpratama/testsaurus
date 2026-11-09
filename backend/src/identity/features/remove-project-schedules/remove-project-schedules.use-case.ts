import { Injectable, NotFoundException } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class RemoveProjectSchedulesUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  async execute(input: { projectId: number; id: string }): Promise<{ deleted: true }> {
    const schedules = await this.scheduler.list({ projectId: input.projectId });
    if (!schedules.some(schedule => schedule.id === input.id)) {
      throw new NotFoundException('Schedule not found in this project');
    }
    return this.scheduler.remove(input.id);
  }
}
