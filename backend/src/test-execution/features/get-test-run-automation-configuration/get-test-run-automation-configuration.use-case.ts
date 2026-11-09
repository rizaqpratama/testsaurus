import { Injectable } from '@nestjs/common';
import { TestRunAutomationConfiguration } from '@testsaurus/shared';
import { ExecutionPlanning } from '../../domain/execution-planning';

@Injectable()
export class GetTestRunAutomationConfigurationUseCase {
  constructor(private readonly planning: ExecutionPlanning) {}

  execute(input: { id: number }): Promise<TestRunAutomationConfiguration> {
    const { id } = input;
    return this.planning.getAutomationConfiguration(id);
  }
}
