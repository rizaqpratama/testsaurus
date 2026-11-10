import { ForbiddenException, Injectable } from '@nestjs/common';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccess, DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { FailureTrendsService } from '../../domain/dashboards/metrics/failure-trends.service';

@Injectable()
export class ListFailureTrendContributorsUseCase {
  constructor(
    private readonly policy: DashboardAccessPolicy,
    private readonly trends: FailureTrendsService,
  ) {}

  async execute(input: { projectId: number; access: DashboardAccess; from: string; to: string; day?: string; scenarioKey?: string; page: string; limit: string }) {
    const { projectId, access, from, to, day, scenarioKey, page, limit } = input;
    if (!this.policy.permits(access, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))
      throw new ForbiddenException('Failure Trends requires test case and test run access');
    return this.trends.contributors(projectId, { from, to }, day ?? null, scenarioKey ?? null, Number(page), Number(limit));
  }
}
