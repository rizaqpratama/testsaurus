import { Injectable, NotFoundException } from '@nestjs/common';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { GithubDispatchSchedules } from '../../domain/github-dispatch-schedules';

@Injectable()
export class DeleteGithubDispatchScheduleUseCase {
  constructor(
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly schedules: GithubDispatchSchedules,
  ) {}

  async execute(input: { testRunId: number }): Promise<void> {
    const { testRunId } = input;
    const schedule = await this.schedules.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    await this.schedulerService.remove(schedule.id);
  }
}
