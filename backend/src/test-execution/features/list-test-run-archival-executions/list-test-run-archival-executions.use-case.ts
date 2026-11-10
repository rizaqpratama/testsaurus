import { Injectable } from '@nestjs/common';
import type { TestRunArchivalExecution } from '@testsaurus/shared';
import { SchedulerAdministrationFacade } from '../../../platform/public/scheduler-administration.facade';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';

@Injectable()
export class ListTestRunArchivalExecutionsUseCase {
  constructor(
    private readonly schedulerService: SchedulerAdministrationFacade,
    private readonly policies: TestRunArchivalPolicies,
  ) {}

  async execute(input: { projectId: number; id: string }): Promise<TestRunArchivalExecution[]> {
    const entity = await this.policies.findOwned(input.projectId, input.id);
    const executions = await this.schedulerService.getExecutions(entity.scheduleId);
    return executions.map((execution) => this.policies.toExecution(execution));
  }
}
