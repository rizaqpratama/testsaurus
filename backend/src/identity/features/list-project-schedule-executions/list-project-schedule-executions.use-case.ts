import { Injectable, NotFoundException } from '@nestjs/common';
import { ScheduledTaskExecution, SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';

@Injectable()
export class ListProjectScheduleExecutionsUseCase {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  async execute(input: { projectId: number; id: string }): Promise<ScheduledTaskExecution[]> {
    const schedules = await this.scheduler.list({ projectId: input.projectId });
    if (!schedules.some(schedule => schedule.id === input.id)) {
      throw new NotFoundException('Schedule not found in this project');
    }
    return this.scheduler.getExecutions(input.id);
  }
}
