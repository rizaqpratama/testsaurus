import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type {
  CreateTestRunArchivalPolicyPayload,
  ScheduleExecutionStatus,
  TestRunArchivalExecution,
  TestRunArchivalPolicy,
  UpdateTestRunArchivalPolicyPayload,
} from '@testsaurus/shared';
import { ScheduleExecution } from '../scheduler/entities/schedule-execution.entity';
import { SchedulerService } from '../scheduler/scheduler.service';
import { TestRunArchivalPolicyEntity } from '../test-execution/domain/test-run-archival-policy.entity';

@Injectable()
export class TestRunArchivalService {
  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    @InjectRepository(ScheduleExecution)
    private readonly executionRepo: Repository<ScheduleExecution>,
    private readonly schedulerService: SchedulerService,
  ) {}

  async list(projectId: number): Promise<TestRunArchivalPolicy[]> {
    const policies = await this.policyRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
    return this.hydratePolicies(policies);
  }

  async create(projectId: number, payload: CreateTestRunArchivalPolicyPayload): Promise<TestRunArchivalPolicy> {
    this.assertCriteria(payload);

    const schedule = await this.schedulerService.create({
      name: payload.name,
      jobType: 'test-run-archival',
      payload: { projectId },
      cronExpression: payload.cronExpression,
      timezone: payload.timezone ?? 'UTC',
      isEnabled: payload.isEnabled ?? true,
      projectId,
    });

    try {
      const entity = await this.policyRepo.save(this.policyRepo.create({
        projectId,
        scheduleId: schedule.id,
        statusMode: payload.statusMode ?? null,
        statuses: payload.statuses ?? [],
        nameMode: payload.nameMode ?? null,
        namePattern: payload.namePattern ?? null,
        executionMode: payload.executionMode ?? null,
        olderThanDays: payload.olderThanDays,
      }));

      await this.schedulerService.update(schedule.id, {
        payload: { policyId: entity.id, projectId },
      });

      return this.get(projectId, entity.id);
    } catch (error) {
      await this.schedulerService.remove(schedule.id).catch(() => undefined);
      throw error;
    }
  }

  async update(projectId: number, id: string, payload: UpdateTestRunArchivalPolicyPayload): Promise<TestRunArchivalPolicy> {
    const entity = await this.getEntity(projectId, id);
    const merged = {
      name: payload.name ?? entity.schedule?.name,
      cronExpression: payload.cronExpression ?? entity.schedule?.cronExpression,
      timezone: payload.timezone ?? entity.schedule?.timezone,
      isEnabled: payload.isEnabled ?? entity.schedule?.isEnabled,
      olderThanDays: payload.olderThanDays ?? entity.olderThanDays,
      statusMode: payload.statusMode !== undefined ? payload.statusMode : entity.statusMode,
      statuses: payload.statuses !== undefined ? payload.statuses : entity.statuses,
      nameMode: payload.nameMode !== undefined ? payload.nameMode : entity.nameMode,
      namePattern: payload.namePattern !== undefined ? payload.namePattern : entity.namePattern,
      executionMode: payload.executionMode !== undefined ? payload.executionMode : entity.executionMode,
    };
    this.assertCriteria(merged);

    Object.assign(entity, {
      statusMode: merged.statusMode ?? null,
      statuses: merged.statuses ?? [],
      nameMode: merged.nameMode ?? null,
      namePattern: merged.namePattern ?? null,
      executionMode: merged.executionMode ?? null,
      olderThanDays: merged.olderThanDays,
    });
    await this.policyRepo.save(entity);
    await this.schedulerService.update(entity.scheduleId, {
      name: merged.name!,
      cronExpression: merged.cronExpression!,
      timezone: merged.timezone ?? 'UTC',
      isEnabled: merged.isEnabled ?? true,
      payload: { policyId: entity.id, projectId },
    });

    return this.get(projectId, id);
  }

  async remove(projectId: number, id: string): Promise<{ deleted: true }> {
    const entity = await this.getEntity(projectId, id);
    await this.schedulerService.remove(entity.scheduleId);
    await this.policyRepo.delete({ id: entity.id });
    return { deleted: true };
  }

  async trigger(projectId: number, id: string): Promise<TestRunArchivalExecution> {
    const entity = await this.getEntity(projectId, id);
    const execution = await this.schedulerService.trigger(entity.scheduleId);
    return this.toExecution(execution);
  }

  async executions(projectId: number, id: string): Promise<TestRunArchivalExecution[]> {
    const entity = await this.getEntity(projectId, id);
    const executions = await this.schedulerService.getExecutions(entity.scheduleId);
    return executions.map((execution) => this.toExecution(execution));
  }

  async get(projectId: number, id: string): Promise<TestRunArchivalPolicy> {
    const entity = await this.getEntity(projectId, id);
    const [policy] = await this.hydratePolicies([entity]);
    return policy;
  }

  private async getEntity(projectId: number, id: string): Promise<TestRunArchivalPolicyEntity> {
    const entity = await this.policyRepo.findOne({
      where: { id, projectId },
      relations: ['schedule'],
    });
    if (!entity) {
      throw new NotFoundException(`Archival policy ${id} not found for project ${projectId}`);
    }
    return entity;
  }

  private async hydratePolicies(policies: TestRunArchivalPolicyEntity[]): Promise<TestRunArchivalPolicy[]> {
    if (policies.length === 0) {
      return [];
    }

    const withSchedules = await Promise.all(
      policies.map(async (policy) => {
        if (policy.schedule) {
          return policy;
        }

        const schedule = await this.schedulerService.findById(policy.scheduleId);
        return { ...policy, schedule };
      }),
    );

    const scheduleIds = withSchedules.map((policy) => policy.scheduleId);
    const executions = await this.executionRepo.find({
      where: { scheduleId: In(scheduleIds) },
      order: { startedAt: 'DESC' },
    });
    const latestBySchedule = new Map<string, ScheduleExecution>();
    for (const execution of executions) {
      if (!latestBySchedule.has(execution.scheduleId)) {
        latestBySchedule.set(execution.scheduleId, execution);
      }
    }

    return withSchedules.map((policy) => ({
      id: policy.id,
      projectId: policy.projectId,
      scheduleId: policy.scheduleId,
      name: policy.schedule.name,
      cronExpression: policy.schedule.cronExpression,
      timezone: policy.schedule.timezone,
      isEnabled: policy.schedule.isEnabled,
      olderThanDays: policy.olderThanDays,
      statusMode: policy.statusMode,
      statuses: policy.statuses ?? [],
      nameMode: policy.nameMode,
      namePattern: policy.namePattern,
      executionMode: policy.executionMode,
      executionCount: policy.schedule.executionCount,
      lastRunAt: policy.schedule.lastRunAt ?? null,
      nextRunAt: policy.schedule.nextRunAt ?? null,
      lastErrorAt: policy.schedule.lastErrorAt ?? null,
      lastErrorMessage: policy.schedule.lastErrorMessage ?? null,
      lastExecution: latestBySchedule.get(policy.scheduleId)
        ? this.toExecution(latestBySchedule.get(policy.scheduleId)!)
        : null,
      createdAt: policy.createdAt,
      updatedAt: policy.updatedAt,
    }));
  }

  private toExecution(execution: ScheduleExecution): TestRunArchivalExecution {
    return {
      id: execution.id,
      scheduleId: execution.scheduleId,
      status: execution.status as ScheduleExecutionStatus,
      startedAt: execution.startedAt,
      finishedAt: execution.finishedAt ?? null,
      result: execution.result as unknown as TestRunArchivalExecution['result'],
      error: execution.error ?? null,
      createdAt: execution.createdAt,
      updatedAt: execution.updatedAt,
    };
  }

  private assertCriteria(payload: {
    olderThanDays: number;
    statusMode?: string | null;
    statuses?: string[];
    nameMode?: string | null;
    namePattern?: string | null;
  }): void {
    if (!Number.isInteger(payload.olderThanDays) || payload.olderThanDays <= 0) {
      throw new BadRequestException('olderThanDays must be a positive integer');
    }

    if (payload.statusMode && (!payload.statuses || payload.statuses.length === 0)) {
      throw new BadRequestException('statuses must be provided when statusMode is configured');
    }

    if (payload.nameMode && !payload.namePattern) {
      throw new BadRequestException('namePattern must be provided when nameMode is configured');
    }

    if (payload.namePattern) {
      try {
        new RegExp(payload.namePattern, 'i');
      } catch {
        throw new BadRequestException('namePattern must be a valid regular expression');
      }
    }
  }
}
