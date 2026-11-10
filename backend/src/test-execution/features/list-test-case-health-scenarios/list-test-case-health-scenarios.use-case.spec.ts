import { ForbiddenException } from '@nestjs/common';
import { Scope } from '../../../identity/public/scopes';
import { DashboardAccessPolicy } from '../../domain/dashboards/dashboard-access.policy';
import { ListTestCaseHealthScenariosUseCase } from './list-test-case-health-scenarios.use-case';

describe('ListTestCaseHealthScenariosUseCase', () => {
  const policy = new DashboardAccessPolicy({} as never);
  const query = { projectId: 4, state: 'flaky' as const, search: 'login', page: '2', limit: '5', historyWindowSize: '7', recencyDays: '14', evaluatedAt: '2026-01-01T00:00:00Z' };
  const readers = { userId: 1, scopes: new Set<string>([Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS]), allScopes: false };

  it('requires both test case and test run read access before reading anything', async () => {
    const health = { page: vi.fn() };
    const useCase = new ListTestCaseHealthScenariosUseCase(policy, health as never);
    for (const scopes of [[], [Scope.READ_TEST_CASES], [Scope.READ_TEST_RUNS]]) {
      await expect(useCase.execute({ ...query, access: { userId: 1, scopes: new Set(scopes), allScopes: false } }))
        .rejects.toThrow(new ForbiddenException('Test Case Health requires test case and test run access'));
    }
    expect(health.page).not.toHaveBeenCalled();
  });

  it('converts the query strings and delegates', async () => {
    const health = { page: vi.fn().mockResolvedValue('page') };
    const useCase = new ListTestCaseHealthScenariosUseCase(policy, health as never);
    await expect(useCase.execute({ ...query, access: readers })).resolves.toBe('page');
    expect(health.page).toHaveBeenCalledWith(4, { historyWindowSize: 7, recencyDays: 14 }, 'flaky', 'login', 2, 5, '2026-01-01T00:00:00Z');
  });

  it('lets a super admin through and rejects an out-of-range configuration before reading', async () => {
    const health = { page: vi.fn().mockResolvedValue('page') };
    const useCase = new ListTestCaseHealthScenariosUseCase(policy, health as never);
    await useCase.execute({ ...query, access: { userId: 1, scopes: new Set(), allScopes: true } });
    expect(health.page).toHaveBeenCalledTimes(1);
    await expect(useCase.execute({ ...query, historyWindowSize: '99', access: readers })).rejects.toThrow('History window');
    expect(health.page).toHaveBeenCalledTimes(1);
  });
});
