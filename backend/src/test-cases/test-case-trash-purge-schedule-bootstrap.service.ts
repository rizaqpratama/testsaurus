import { Injectable, OnModuleInit } from '@nestjs/common';
import { TEST_CASE_TRASH_PURGE_JOB_TYPE } from '@testsaurus/shared';
import { SchedulerService } from '../scheduler/scheduler.service';

@Injectable()
export class TestCaseTrashPurgeScheduleBootstrapService implements OnModuleInit {
  constructor(private readonly scheduler: SchedulerService) {}

  async onModuleInit(): Promise<void> {
    const schedules = await this.scheduler.list({ projectId: null });
    if (schedules.some((schedule) => schedule.jobType === TEST_CASE_TRASH_PURGE_JOB_TYPE)) return;
    await this.scheduler.create({
      name: 'Daily test case trash purge',
      jobType: TEST_CASE_TRASH_PURGE_JOB_TYPE,
      cronExpression: '30 1 * * *',
      timezone: 'Asia/Jakarta',
      isEnabled: true,
      payload: {},
    });
  }
}
