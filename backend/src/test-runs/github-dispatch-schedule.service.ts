import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  GithubDispatchSchedule,
  GithubDispatchScheduleExecution,
  GithubDispatchScheduleRecurrence,
  UpdateGithubDispatchSchedulePayload,
  UpsertGithubDispatchSchedulePayload,
} from '@testsaurus/shared';
import {
  GITHUB_TEST_RUN_DISPATCH_JOB_TYPE,
  compileGithubDispatchCronExpression,
  normalizeGithubTestRunDispatchPayload,
  validateGithubDispatchScheduleRecurrence,
} from '@testsaurus/shared';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { Schedule } from '../scheduler/entities/schedule.entity';
import { SchedulerService } from '../scheduler/scheduler.service';
import { TestRun } from '../test-execution/domain/test-run.entity';

type StoredPayload = {
  projectId: number;
  testRunId: number;
  actorUserId: number;
  recurrence: GithubDispatchScheduleRecurrence;
};

@Injectable()
export class GithubDispatchScheduleService {
  constructor(
    @InjectRepository(Schedule)
    private readonly scheduleRepo: Repository<Schedule>,
    @InjectRepository(ScheduleExecution)
    private readonly executionRepo: Repository<ScheduleExecution>,
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    private readonly schedulerService: SchedulerService,
  ) {}

  async get(testRunId: number): Promise<GithubDispatchSchedule> {
    const schedule = await this.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    return this.hydrateSchedule(schedule);
  }

  async upsert(
    testRunId: number,
    actorUserId: number,
    payload: UpsertGithubDispatchSchedulePayload,
  ): Promise<GithubDispatchSchedule> {
    const run = await this.requireAutomatedRun(testRunId);
    this.assertRecurrence(payload.recurrence);

    const existing = await this.findScheduleForRun(testRunId);
    const cronExpression = compileGithubDispatchCronExpression(payload.recurrence);
    const isEnabled = payload.isEnabled ?? true;

    if (existing) {
      const current = this.readStoredPayload(existing);
      const enabling = isEnabled && !existing.isEnabled;
      const actorId = enabling ? actorUserId : current.actorUserId;
      const storedPayload = this.buildPayload(run.projectId, testRunId, actorId, payload.recurrence);
      const updated = await this.schedulerService.update(existing.id, {
        cronExpression,
        timezone: payload.recurrence.timezone,
        isEnabled,
        payload: storedPayload,
      });
      return this.hydrateSchedule(updated);
    }

    const storedPayload = this.buildPayload(run.projectId, testRunId, actorUserId, payload.recurrence);
    const schedule = await this.schedulerService.create({
      name: `GitHub CI — ${run.name}`,
      jobType: GITHUB_TEST_RUN_DISPATCH_JOB_TYPE,
      payload: storedPayload,
      cronExpression,
      timezone: payload.recurrence.timezone,
      isEnabled,
      projectId: run.projectId,
    });
    return this.hydrateSchedule(schedule);
  }

  async update(
    testRunId: number,
    actorUserId: number,
    payload: UpdateGithubDispatchSchedulePayload,
  ): Promise<GithubDispatchSchedule> {
    const schedule = await this.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }

    const current = this.readStoredPayload(schedule);
    const recurrence = payload.recurrence ?? current.recurrence;
    this.assertRecurrence(recurrence);

    const enabling = payload.isEnabled === true && !schedule.isEnabled;
    const actorId = enabling ? actorUserId : current.actorUserId;
    const storedPayload = this.buildPayload(current.projectId, testRunId, actorId, recurrence);

    const updated = await this.schedulerService.update(schedule.id, {
      cronExpression: compileGithubDispatchCronExpression(recurrence),
      timezone: recurrence.timezone,
      isEnabled: payload.isEnabled ?? schedule.isEnabled,
      payload: storedPayload,
    });
    return this.hydrateSchedule(updated);
  }

  async remove(testRunId: number): Promise<void> {
    const schedule = await this.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    await this.schedulerService.remove(schedule.id);
  }

  async trigger(testRunId: number): Promise<GithubDispatchScheduleExecution> {
    const schedule = await this.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    const execution = await this.schedulerService.trigger(schedule.id);
    return this.toExecution(execution);
  }

  async executions(testRunId: number): Promise<GithubDispatchScheduleExecution[]> {
    const schedule = await this.findScheduleForRun(testRunId);
    if (!schedule) {
      throw new NotFoundException(`No GitHub dispatch schedule found for test run #${testRunId}`);
    }
    const rows = await this.schedulerService.getExecutions(schedule.id);
    return rows.map((execution) => this.toExecution(execution));
  }

  async removeForTestRun(testRunId: number, projectId: number): Promise<void> {
    const schedule = await this.findScheduleForRun(testRunId, projectId);
    if (schedule) {
      await this.schedulerService.remove(schedule.id).catch(() => undefined);
    }
  }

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

  private assertRecurrence(recurrence: GithubDispatchScheduleRecurrence): void {
    try {
      validateGithubDispatchScheduleRecurrence(recurrence);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Invalid recurrence');
    }
  }

  private buildPayload(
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

  private readStoredPayload(schedule: Schedule): StoredPayload {
    const raw = schedule.payload ?? {};
    const { projectId, testRunId, actorUserId } = normalizeGithubTestRunDispatchPayload(raw) as StoredPayload;
    const recurrence = raw.recurrence as GithubDispatchScheduleRecurrence | undefined;
    if (!recurrence) {
      throw new BadRequestException('Schedule payload is missing recurrence metadata');
    }
    return { projectId, testRunId, actorUserId, recurrence };
  }

  private async findScheduleForRun(testRunId: number, projectId?: number): Promise<Schedule | null> {
    const qb = this.scheduleRepo
      .createQueryBuilder('schedule')
      .where('schedule.jobType = :jobType', { jobType: GITHUB_TEST_RUN_DISPATCH_JOB_TYPE })
      .andWhere("schedule.payload ->> 'testRunId' = :testRunId", { testRunId: String(testRunId) });

    if (projectId !== undefined) {
      qb.andWhere('schedule.projectId = :projectId', { projectId });
    }

    return qb.orderBy('schedule.createdAt', 'DESC').getOne();
  }

  private async hydrateSchedule(schedule: Schedule): Promise<GithubDispatchSchedule> {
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

  private toExecution(execution: ScheduleExecution): GithubDispatchScheduleExecution {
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
}
