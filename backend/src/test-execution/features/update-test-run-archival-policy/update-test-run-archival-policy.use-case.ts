import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { TestRunArchivalPolicy, UpdateTestRunArchivalPolicyPayload } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { assertArchivalCriteria } from '../../domain/test-run-archival-criteria';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';
import { TestRunArchivalPolicyEntity } from '../../domain/test-run-archival-policy.entity';

@Injectable()
export class UpdateTestRunArchivalPolicyUseCase {
  constructor(
    @InjectRepository(TestRunArchivalPolicyEntity)
    private readonly policyRepo: Repository<TestRunArchivalPolicyEntity>,
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly policies: TestRunArchivalPolicies,
  ) {}

  async execute(input: { projectId: number; id: string; payload: UpdateTestRunArchivalPolicyPayload }): Promise<TestRunArchivalPolicy> {
    const { projectId, id, payload } = input;
    const entity = await this.policies.findOwned(projectId, id);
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
    assertArchivalCriteria(merged);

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

    return this.policies.get(projectId, id);
  }
}
