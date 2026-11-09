import { Injectable, NotFoundException } from '@nestjs/common';
import { SchedulerService } from '../../../scheduler/scheduler.service';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';
import type { GithubDispatchScheduleExecution } from '@testsaurus/shared';

@Injectable()
export class ListGithubDispatchScheduleExecutionsUseCase {
  constructor(
    private readonly schedulerService: SchedulerService,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  async execute(input: { testRunId: number }): Promise<GithubDispatchScheduleExecution[]> {
    const { testRunId } = input;
    const schedule = await this.schedules.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    const rows = await this.schedulerService.getExecutions(schedule.id);
    return rows.map((execution) => this.schedules.toExecution(execution));
  }
}
