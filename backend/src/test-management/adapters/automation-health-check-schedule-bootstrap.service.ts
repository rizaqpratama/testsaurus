import { Injectable, OnModuleInit } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';
import {
  AUTOMATION_HEALTH_CHECK_JOB_TYPE,
  AUTOMATION_HEALTH_CHECK_SCHEDULE_NAME,
  DEFAULT_AUTOMATION_INACTIVITY_DAYS,
} from '../domain/automation-health-check.constants';

@Injectable()
export class AutomationHealthCheckScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}

  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (schedules.some((schedule) => schedule.jobType === AUTOMATION_HEALTH_CHECK_JOB_TYPE)) {
      return;
    }
    await this.scheduler.create({
      name: AUTOMATION_HEALTH_CHECK_SCHEDULE_NAME,
      jobType: AUTOMATION_HEALTH_CHECK_JOB_TYPE,
      cronExpression: '20 0 * * *',
      timezone: 'UTC',
      isEnabled: true,
      payload: { inactivityDays: DEFAULT_AUTOMATION_INACTIVITY_DAYS },
    });
  }
}
