import { Injectable, NotFoundException } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import type { GithubDispatchScheduleExecution } from '@testsaurus/shared';

@Injectable()
export class TriggerGithubDispatchScheduleUseCase {
  constructor(
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  async execute(input: { testRunId: number }): Promise<GithubDispatchScheduleExecution> {
    const { testRunId } = input;
    const schedule = await this.schedules.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    const execution = await this.schedulerService.trigger(schedule.id);
    return this.schedules.toExecution(execution);
  }
}
