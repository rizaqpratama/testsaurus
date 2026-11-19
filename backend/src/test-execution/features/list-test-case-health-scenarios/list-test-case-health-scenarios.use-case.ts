import { ForbiddenException, Injectable } from '@nestjs/common';
import type { TestCaseHealthState } from '@testsaurus/shared';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccess, DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { TestCaseHealthService, parseHealthConfig } from '../../domain/dashboards/metrics/test-case-health.service';

@Injectable()
export class ListTestCaseHealthScenariosUseCase {
  constructor(
    private readonly policy: DashboardAccessPolicy,
    private readonly health: TestCaseHealthService,
  ) {}

  /** Query values arrive as strings; they are validated and converted after the access check. */
  async execute(input: {
    projectId: number;
    access: DashboardAccess;
    state: TestCaseHealthState;
    search: string;
    page: string;
    limit: string;
    historyWindowSize: string;
    recencyDays: string;
    evaluatedAt?: string;
  }) {
    const { projectId, access, state, search, page, limit, historyWindowSize, recencyDays, evaluatedAt } = input;
    if (!this.policy.permits(access, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))
      throw new ForbiddenException('Test Case Health requires test case and test run access');
    const config = parseHealthConfig({ historyWindowSize: Number(historyWindowSize), recencyDays: Number(recencyDays) });
    return this.health.page(projectId, config, state, search, Number(page), Number(limit), evaluatedAt);
  }
}
