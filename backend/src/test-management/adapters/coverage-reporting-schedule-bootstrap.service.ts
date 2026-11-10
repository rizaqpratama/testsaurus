import { Injectable, OnModuleInit } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';

@Injectable()
export class CoverageReportingScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}
  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (
      schedules.some((schedule) => schedule.jobType === 'project-test-coverage')
    )
      return;
    await this.scheduler.create({
      name: 'Project test coverage snapshot',
      jobType: 'project-test-coverage',
      cronExpression: '0 1 * * *',
      timezone: 'UTC',
      isEnabled: true,
    });
  }
}
