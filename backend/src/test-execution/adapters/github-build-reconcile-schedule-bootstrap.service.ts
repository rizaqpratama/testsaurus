import { Injectable, OnModuleInit } from '@nestjs/common';
import { DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES, GITHUB_BUILD_RECONCILE_JOB_TYPE } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';

@Injectable()
export class GithubBuildReconcileScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerAdministrationFacade) {}

  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (schedules.some((schedule) => schedule.jobType === GITHUB_BUILD_RECONCILE_JOB_TYPE)) return;
    await this.scheduler.create({
      name: 'GitHub build reconcile',
      jobType: GITHUB_BUILD_RECONCILE_JOB_TYPE,
      cronExpression: '*/5 * * * *',
      timezone: 'Asia/Jakarta',
      isEnabled: true,
      payload: { graceMinutes: DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES },
    });
  }
}
