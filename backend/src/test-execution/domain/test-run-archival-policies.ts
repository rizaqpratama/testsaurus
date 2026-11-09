import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import type { ScheduleExecutionStatus, TestRunArchivalExecution, TestRunArchivalPolicy } from '@testsaurus/shared';
import { ScheduleExecution } from '../../platform/scheduling/entities/schedule-execution.entity';
import { ScheduledTaskExecution } from '../../platform/public/scheduler-administration.facade';
import { SchedulerAdministrationFacade } from '../../platform/public/scheduler-administration.facade';
import { TestRunArchivalPolicyEntity } from './test-run-archival-policy.entity';

/** Looks up archival policies and assembles them with their schedule state for the API. */
@Injectable()
export class TestRunArchivalPolicies {
  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    @InjectRepository(ScheduleExecution)
    private readonly executionRepo: Repository<ScheduleExecution>,
    private readonly schedulerService: SchedulerAdministrationFacade,
  ) {}

  async list(projectId: number): Promise<TestRunArchivalPolicy[]> {
    const policies = await this.policyRepo.find({ where: { projectId }, order: { createdAt: 'DESC' } });
    return this.hydrate(policies);
  }

  async get(projectId: number, id: string): Promise<TestRunArchivalPolicy> {
    const entity = await this.findOwned(projectId, id);
    const [policy] = await this.hydrate([entity]);
    return policy;
  }

  async findOwned(projectId: number, id: string): Promise<TestRunArchivalPolicyEntity> {
    const entity = await this.policyRepo.findOne({
      where: { id, projectId },
      relations: ['schedule'],
    });
    if (!entity) {
      throw new NotFoundException(`Archival policy ${id} not found for project ${projectId}`);
    }
    return entity;
  }

  toExecution(execution: ScheduledTaskExecution): TestRunArchivalExecution {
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

  private async hydrate(policies: TestRunArchivalPolicyEntity[]): Promise<TestRunArchivalPolicy[]> {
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
}
