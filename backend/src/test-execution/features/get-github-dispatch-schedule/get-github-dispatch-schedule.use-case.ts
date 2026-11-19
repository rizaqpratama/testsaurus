import { Injectable, NotFoundException } from '@nestjs/common';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import type { GithubDispatchSchedule } from '@testsaurus/shared';

@Injectable()
export class GetGithubDispatchScheduleUseCase {
  constructor(
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  async execute(input: { testRunId: number }): Promise<GithubDispatchSchedule> {
    const { testRunId } = input;
    const schedule = await this.schedules.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    return this.schedules.hydrateSchedule(schedule);
  }
}
