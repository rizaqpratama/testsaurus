import { Injectable } from '@nestjs/common';
import { AutomationBuildExclusions } from '../../domain/automation-build-exclusions';

@Injectable()
export class ListProjectBuildExclusionsUseCase {
  constructor(private readonly exclusions: AutomationBuildExclusions) {}

  execute(input: { projectId: number }) {
    return this.exclusions.list(input.projectId);
  }
}
