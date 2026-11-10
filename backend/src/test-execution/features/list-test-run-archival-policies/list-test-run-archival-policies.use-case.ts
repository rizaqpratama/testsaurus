import { Injectable } from '@nestjs/common';
import type { TestRunArchivalPolicy } from '@testsaurus/shared';
import { TestRunArchivalPolicies } from '../../domain/test-run-archival-policies';

@Injectable()
export class ListTestRunArchivalPoliciesUseCase {
  constructor(private readonly policies: TestRunArchivalPolicies) {}

  execute(input: { projectId: number }): Promise<TestRunArchivalPolicy[]> {
    return this.policies.list(input.projectId);
  }
}
