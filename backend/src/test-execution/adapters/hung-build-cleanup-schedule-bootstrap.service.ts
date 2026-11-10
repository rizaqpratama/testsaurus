import { Injectable, OnModuleInit } from '@nestjs/common';
import { DEFAULT_HUNG_BUILD_MAX_AGE_HOURS, HUNG_BUILD_CLEANUP_JOB_TYPE } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';

@Injectable()
export class HungBuildCleanupScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}

  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (schedules.some((schedule) => schedule.jobType === HUNG_BUILD_CLEANUP_JOB_TYPE)) return;
    await this.scheduler.create({
      name: 'Nightly hung build cleanup',
      jobType: HUNG_BUILD_CLEANUP_JOB_TYPE,
      cronExpression: '0 1 * * *',
      timezone: 'Asia/Jakarta',
      isEnabled: true,
      payload: { maxAgeHours: DEFAULT_HUNG_BUILD_MAX_AGE_HOURS },
    });
  }
}
