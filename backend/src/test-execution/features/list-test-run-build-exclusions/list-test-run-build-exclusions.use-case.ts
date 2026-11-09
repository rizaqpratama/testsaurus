import { Injectable } from '@nestjs/common';
import { AutomationBuildExclusions } from '../../domain/automation-build-exclusions';

@Injectable()
export class ListTestRunBuildExclusionsUseCase {
  constructor(private readonly exclusions: AutomationBuildExclusions) {}

  execute(input: { projectId: number; testRunId: number }) {
    return this.exclusions.list(input.projectId, input.testRunId);
  }
}
