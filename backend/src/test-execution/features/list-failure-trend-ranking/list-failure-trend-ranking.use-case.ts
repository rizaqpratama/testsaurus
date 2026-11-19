import { ForbiddenException, Injectable } from '@nestjs/common';
import type { ExecutionPeriod } from '@testsaurus/shared';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccess, DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { FailureTrendsService } from '../../domain/dashboards/metrics/failure-trends.service';

@Injectable()
export class ListFailureTrendRankingUseCase {
  constructor(
    private readonly policy: DashboardAccessPolicy,
    private readonly trends: FailureTrendsService,
  ) {}

  async execute(input: { projectId: number; access: DashboardAccess; from: string; to: string; sortBy: string; page: string; limit: string }) {
    const { projectId, access, from, to, sortBy, page, limit } = input;
    if (!this.policy.permits(access, [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]))
      throw new ForbiddenException('Failure Trends requires test case and test run access');
    return this.trends.ranking(projectId, { kind: 'custom', from, to } as ExecutionPeriod, sortBy as 'failure_count' | 'failure_percentage', Number(page), Number(limit));
  }
}
