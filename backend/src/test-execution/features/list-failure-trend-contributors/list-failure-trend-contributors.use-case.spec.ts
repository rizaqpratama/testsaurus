import { ForbiddenException } from '@nestjs/common';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { ListFailureTrendContributorsUseCase } from './list-failure-trend-contributors.use-case';

describe('ListFailureTrendContributorsUseCase', () => {
  const policy = new DashboardAccessPolicy({} as never);
  const readers = { userId: 1, scopes: new Set<string>([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]), allScopes: false };

  it('requires both read scopes and defaults the optional filters to null', async () => {
    const trends = { contributors: vi.fn().mockResolvedValue('contributors') };
    const useCase = new ListFailureTrendContributorsUseCase(policy, trends as never);
    const input = { projectId: 4, from: '2026-01-01', to: '2026-01-31', page: '1', limit: '20' };
    await expect(useCase.execute({ ...input, access: { userId: 1, scopes: new Set(), allScopes: false } }))
      .rejects.toThrow(new ForbiddenException('Failure Trends requires test case and test run access'));
    expect(trends.contributors).not.toHaveBeenCalled();
    await useCase.execute({ ...input, access: readers });
    expect(trends.contributors).toHaveBeenLastCalledWith(4, { from: '2026-01-01', to: '2026-01-31' }, null, null, 1, 20);
    await useCase.execute({ ...input, day: '2026-01-05', scenarioKey: 'TC-1', access: readers });
    expect(trends.contributors).toHaveBeenLastCalledWith(4, { from: '2026-01-01', to: '2026-01-31' }, '2026-01-05', 'TC-1', 1, 20);
  });
});
