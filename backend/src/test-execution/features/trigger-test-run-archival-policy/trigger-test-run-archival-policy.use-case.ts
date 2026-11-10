import { Injectable } from '@nestjs/common';
import type { TestRunArchivalExecution } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';

@Injectable()
export class TriggerTestRunArchivalPolicyUseCase {
  constructor(
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly policies: TestRunArchivalPolicies,
  ) {}

  async execute(input: { projectId: number; id: string }): Promise<TestRunArchivalExecution> {
    const entity = await this.policies.findOwned(input.projectId, input.id);
    const execution = await this.schedulerService.trigger(entity.scheduleId);
    return this.policies.toExecution(execution);
  }
}
