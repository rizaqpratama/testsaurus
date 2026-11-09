import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GITHUB_TEST_RUN_DISPATCH_JOB_TYPE, normalizeGithubTestRunDispatchPayload, validateGithubDispatchScheduleRecurrence } from '@testsaurus/shared';
import { ScheduleExecution } from '../../platform/scheduling/entities/schedule-execution.entity';
import { ScheduledTaskExecution } from '../../platform/public/scheduler-administration.facade';
import { Schedule } from '../../platform/scheduling/entities/schedule.entity';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';
import type { GithubDispatchSchedule, GithubDispatchScheduleExecution, GithubDispatchScheduleRecurrence } from '@testsaurus/shared';

type StoredPayload = {
  projectId: number;
  testRunId: number;
  actorUserId: number;
  recurrence: GithubDispatchScheduleRecurrence;
};

@Injectable()
export class GithubDispatchSchedules {
  constructor(
    @InjectRepository(Schedule)
    private readonly scheduleRepo: Repository<Schedule>,
    @InjectRepository(ScheduleExecution)
    private readonly executionRepo: Repository<ScheduleExecution>,
    private readonly schedulerService: SchedulerAdministrationFacade,
  ) {}

  toExecution(execution: ScheduledTaskExecution): GithubDispatchScheduleExecution {
    return {
      id: execution.id,
      scheduleId: execution.scheduleId,
      status: execution.status,
      startedAt: execution.startedAt,
      finishedAt: execution.finishedAt ?? null,
      result: execution.result as unknown as GithubDispatchScheduleExecution['result'],
      error: execution.error ?? null,
      createdAt: execution.createdAt,
      updatedAt: execution.updatedAt,
    };
  }

  async findScheduleForRun(testRunId: number, projectId?: number): Promise<Schedule | null> {
    const qb = this.scheduleRepo
      .createQueryBuilder('schedule')
      .where('schedule.jobType = :jobType', { jobType: GITHUB_TEST_RUN_DISPATCH_JOB_TYPE })
      .andWhere("schedule.payload ->> 'testRunId' = :testRunId", { testRunId: String(testRunId) });

    if (projectId !== undefined) {
      qb.andWhere('schedule.projectId = :projectId', { projectId });
    }

    return qb.orderBy('schedule.createdAt', 'DESC').getOne();
  }

  readStoredPayload(schedule: Schedule): StoredPayload {
    const raw = schedule.payload ?? {};
    const { projectId, testRunId, actorUserId } = normalizeGithubTestRunDispatchPayload(raw) as StoredPayload;
    const recurrence = raw.recurrence as GithubDispatchScheduleRecurrence | undefined;
    if (!recurrence) {
      throw new BadRequestException('Schedule payload is missing recurrence metadata');
    }
    return { projectId, testRunId, actorUserId, recurrence };
  }

  async hydrateSchedule(schedule: Schedule): Promise<GithubDispatchSchedule> {
    const stored = this.readStoredPayload(schedule);
    const latest = await this.executionRepo.findOne({
      where: { scheduleId: schedule.id },
      order: { startedAt: 'DESC' },
    });

    return {
      scheduleId: schedule.id,
      testRunId: stored.testRunId,
      projectId: stored.projectId,
      actorUserId: stored.actorUserId,
      recurrence: stored.recurrence,
      cronExpression: schedule.cronExpression,
      timezone: schedule.timezone,
      isEnabled: schedule.isEnabled,
      executionCount: schedule.executionCount,
      lastRunAt: schedule.lastRunAt ?? null,
      nextRunAt: schedule.nextRunAt ?? null,
      lastErrorAt: schedule.lastErrorAt ?? null,
      lastErrorMessage: schedule.lastErrorMessage ?? null,
      lastExecution: latest ? this.toExecution(latest) : null,
      createdAt: schedule.createdAt,
      updatedAt: schedule.updatedAt,
    };
  }

  buildPayload(
    projectId: number,
    testRunId: number,
    actorUserId: number,
    recurrence: GithubDispatchScheduleRecurrence,
  ): Record<string, unknown> {
    return normalizeGithubTestRunDispatchPayload({
      projectId,
      testRunId,
      actorUserId,
      recurrence,
    });
  }

  assertRecurrence(recurrence: GithubDispatchScheduleRecurrence): void {
    try {
      validateGithubDispatchScheduleRecurrence(recurrence);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid recurrence');
    }
  }

  async removeForTestRun(testRunId: number, projectId: number): Promise<void> {
    const schedule = await this.findScheduleForRun(testRunId, projectId);
    if (schedule) {
      await this.schedulerService.remove(schedule.id).catch(() => undefined);
    }
  }
}
