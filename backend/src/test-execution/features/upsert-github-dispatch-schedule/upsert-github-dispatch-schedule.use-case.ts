import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GITHUB_TEST_RUN_DISPATCH_JOB_TYPE, compileGithubDispatchCronExpression } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { TestRun } from '../../domain/test-run.entity';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import type { GithubDispatchSchedule, UpsertGithubDispatchSchedulePayload } from '@testsaurus/shared';

@Injectable()
export class UpsertGithubDispatchScheduleUseCase {
  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  private async requireAutomatedRun(testRunId: number): Promise<TestRun> {
    const run = await this.runRepo.findOne({ where: { id: testRunId } });
    if (!run) {
      throw new NotFoundException(`Test run #${testRunId} not found`);
    }
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('GitHub dispatch schedules are only supported for automated test runs');
    }
    return run;
  }

  async execute(input: { testRunId: number; actorUserId: number; payload: UpsertGithubDispatchSchedulePayload }): Promise<GithubDispatchSchedule> {
    const { testRunId, actorUserId, payload } = input;
    const run = await this.requireAutomatedRun(testRunId);
    this.schedules.assertRecurrence(payload.recurrence);

    const existing = await this.schedules.findScheduleForRun(testRunId);
    const cronExpression = compileGithubDispatchCronExpression(payload.recurrence);
    const isEnabled = payload.isEnabled ?? true;

    if (existing) {
      const current = this.schedules.readStoredPayload(existing);
      const enabling = isEnabled && !existing.isEnabled;
      const actorId = enabling ? actorUserId : current.actorUserId;
      const storedPayload = this.schedules.buildPayload(run.projectId, testRunId, actorId, payload.recurrence);
      const updated = await this.schedulerService.update(existing.id, {
        cronExpression,
        timezone: payload.recurrence.timezone,
        isEnabled,
        payload: storedPayload,
      });
      return this.schedules.hydrateSchedule(updated);
    }

    const storedPayload = this.schedules.buildPayload(run.projectId, testRunId, actorUserId, payload.recurrence);
    const schedule = await this.schedulerService.create({
      name: `GitHub CI — ${run.name}`,
      jobType: GITHUB_TEST_RUN_DISPATCH_JOB_TYPE,
      payload: storedPayload,
      cronExpression,
      timezone: payload.recurrence.timezone,
      isEnabled,
      projectId: run.projectId,
    });
    return this.schedules.hydrateSchedule(schedule);
  }
}
