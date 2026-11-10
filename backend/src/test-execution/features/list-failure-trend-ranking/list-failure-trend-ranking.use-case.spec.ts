import { ForbiddenException } from '@nestjs/common';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { ListFailureTrendRankingUseCase } from './list-failure-trend-ranking.use-case';

describe('ListFailureTrendRankingUseCase', () => {
  const policy = new DashboardAccessPolicy({} as never);
  const readers = { userId: 1, scopes: new Set<string>([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]), allScopes: false };

  it('requires both read scopes, then converts paging and the period', async () => {
    const trends = { ranking: vi.fn().mockResolvedValue('ranking') };
    const useCase = new ListFailureTrendRankingUseCase(policy, trends as never);
    const input = { projectId: 4, from: '2026-01-01', to: '2026-01-31', sortBy: 'failure_percentage', page: '3', limit: '10' };
    await expect(useCase.execute({ ...input, access: { userId: 1, scopes: new Set([Scope.READ_TEST_CASES]), allScopes: false } }))
      .rejects.toThrow(new ForbiddenException('Failure Trends requires test case and test run access'));
    expect(trends.ranking).not.toHaveBeenCalled();
    await expect(useCase.execute({ ...input, access: readers })).resolves.toBe('ranking');
    expect(trends.ranking).toHaveBeenCalledWith(4, { kind: 'custom', from: '2026-01-01', to: '2026-01-31' }, 'failure_percentage', 3, 10);
  });
});
