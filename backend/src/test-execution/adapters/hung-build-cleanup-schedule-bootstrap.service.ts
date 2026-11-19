import { Injectable, OnModuleInit } from '@nestjs/common';
import { DEFAULT_HUNG_BUILD_MAX_AGE_HOURS, HUNG_BUILD_CLEANUP_JOB_TYPE, parseHungBuildCleanupPayload } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';

/** `HUNG_BUILD_MAX_AGE_HOURS` seeds the schedule's first payload; an invalid value falls back to the default. */
function readEnvMaxAgeHours(): number {
  const raw = process.env.HUNG_BUILD_MAX_AGE_HOURS;
  if (raw == null || raw.trim() === '') return DEFAULT_HUNG_BUILD_MAX_AGE_HOURS;
  try {
    return parseHungBuildCleanupPayload({ maxAgeHours: Number(raw) }).maxAgeHours;
  } catch {
    return DEFAULT_HUNG_BUILD_MAX_AGE_HOURS;
  }
}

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
      payload: { maxAgeHours: readEnvMaxAgeHours() },
    });
  }
}
