import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { CreateTestRunArchivalPolicyPayload, TestRunArchivalPolicy } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { assertArchivalCriteria } from '../../domain/test-run-archival-criteria';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';
import { TestRunArchivalPolicyEntity } from '../../domain/test-run-archival-policy.entity';

@Injectable()
export class CreateTestRunArchivalPolicyUseCase {
  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly policies: TestRunArchivalPolicies,
  ) {}

  async execute(input: { projectId: number; payload: CreateTestRunArchivalPolicyPayload }): Promise<TestRunArchivalPolicy> {
    const { projectId, payload } = input;
    assertArchivalCriteria(payload);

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

      return this.policies.get(projectId, entity.id);
    } catch (error) {
      await this.schedulerService.remove(schedule.id).catch(() => undefined);
      throw error;
    }
  }
}
