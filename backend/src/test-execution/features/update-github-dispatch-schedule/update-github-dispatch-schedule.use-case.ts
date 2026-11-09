import { Injectable, NotFoundException } from '@nestjs/common';
import { compileGithubDispatchCronExpression } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import type { GithubDispatchSchedule, UpdateGithubDispatchSchedulePayload } from '@testsaurus/shared';

@Injectable()
export class UpdateGithubDispatchScheduleUseCase {
  constructor(
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  async execute(input: { testRunId: number; actorUserId: number; payload: UpdateGithubDispatchSchedulePayload }): Promise<GithubDispatchSchedule> {
    const { testRunId, actorUserId, payload } = input;
    const schedule = await this.schedules.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }

    const current = this.schedules.readStoredPayload(schedule);
    const recurrence = payload.recurrence ?? current.recurrence;
    this.schedules.assertRecurrence(recurrence);

    const enabling = payload.isEnabled === true && !schedule.isEnabled;
    const actorId = enabling ? actorUserId : current.actorUserId;
    const storedPayload = this.schedules.buildPayload(current.projectId, testRunId, actorId, recurrence);

    const updated = await this.schedulerService.update(schedule.id, {
      cronExpression: compileGithubDispatchCronExpression(recurrence),
      timezone: recurrence.timezone,
      isEnabled: payload.isEnabled ?? schedule.isEnabled,
      payload: storedPayload,
    });
    return this.schedules.hydrateSchedule(updated);
  }
}
