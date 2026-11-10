import { Injectable, OnModuleInit } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';

const JOB_NAME = 'Project automation failure-rate reporting';

/** Registers the daily failure-rate refresh schedule on first boot. */
@Injectable()
export class AutomationReportingScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (schedules.some((schedule) => schedule.jobType === 'project-automation-failure-rate')) return;
    await this.scheduler.create({ name: JOB_NAME, jobType: 'project-automation-failure-rate', cronExpression: '10 0 * * *', timezone: 'UTC', isEnabled: true } as any);
  }
}
