import { Injectable } from '@nestjs/common';
import { SchedulerService } from '../../scheduler/scheduler.service';
import { CreateScheduleDto } from './create-schedule.dto';
import { UpdateScheduleDto } from './update-schedule.dto';

export interface ScheduledTaskRecord {
  id: string; name: string; jobType: string; payload: Record<string, unknown> | null;
  cronExpression: string; timezone: string; isEnabled: boolean; projectId: number | null;
  lastRunAt: Date | null; nextRunAt: Date | null; lastErrorAt: Date | null;
  lastErrorMessage: string | null; executionCount: number; createdAt: Date; updatedAt: Date;
}
export interface ScheduledTaskExecution {
  id: string; scheduleId: string; status: 'running' | 'completed' | 'failed';
  startedAt: Date; finishedAt: Date | null; result: Record<string, unknown> | null;
  error: string | null; createdAt: Date; updatedAt: Date;
}

/** Generic scheduler administration. HTTP access policy is supplied by Identity. */
@Injectable()
export class SchedulerAdministrationFacade {
  constructor(private readonly scheduler: SchedulerService) {}
  async list(options?: { projectId?: number | null }): Promise<ScheduledTaskRecord[]> {
    return (await this.scheduler.list(options)).map(row => ({ ...row }));
  }
  async create(input: CreateScheduleDto): Promise<ScheduledTaskRecord> {
    return { ...await this.scheduler.create(input) };
  }
  async update(id: string, input: UpdateScheduleDto): Promise<ScheduledTaskRecord> {
    return { ...await this.scheduler.update(id, input) };
  }
  remove(id: string): Promise<{ deleted: true }> { return this.scheduler.remove(id); }
  async trigger(id: string): Promise<ScheduledTaskExecution> {
    return { ...await this.scheduler.trigger(id) };
  }
  async getExecutions(id: string): Promise<ScheduledTaskExecution[]> {
    return (await this.scheduler.getExecutions(id)).map(row => ({ ...row }));
  }
}
