import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { ListTestRunInvalidGherkinCasesUseCase } from './list-test-run-invalid-gherkin-cases.use-case';

describe('Run-scoped invalid Gherkin', () => {
  const valid = 'Feature: ok\n  Scenario: fine\n    Given a step';
  const invalid = 'Feature: bad\n  Scenario: broken\n    Given a step\n    BLA BLA BLA';
  const service = (mode: string, members: number[], definitions: unknown[]) => {
    const query = vi.fn().mockImplementation((sql: string) => {
      if (sql.startsWith('SELECT id, name')) return mode ? [{ id: 14, name: 'Run', executionMode: mode }] : [];
      return members.map((id) => ({ id }));
    });
    const transaction = vi.fn().mockImplementation((_isolation, fn) => fn({ query }));
    const projectCaseIds = vi.fn().mockResolvedValue([1, 2, 3]);
    const runnableDefinitions = vi.fn().mockResolvedValue(definitions);
    const scope = {};
    const svc = new ListTestRunInvalidGherkinCasesUseCase({ transaction } as any, { projectCaseIds } as any,
      { current: () => scope } as any, { runnableDefinitions } as any);
    return { query, svc, projectCaseIds, runnableDefinitions, scope };
  };

  it.each([
    ['automated', 'test_run_configured_test_cases membership'],
    ['manual', 'item."testRunExecutionId" = run."currentExecutionId"'],
  ])('uses the %s start-gate membership regardless of coverage and lists each invalid case once', async (mode, fragment) => {
    const { query, svc, projectCaseIds, runnableDefinitions, scope } = service(mode, [1, 2], [
      { id: 2, refId: 'TC-2', title: 'Bad', content: invalid },
      { id: 1, refId: 'TC-1', title: 'Good', content: valid },
    ]);
    const result = await svc.execute({ projectId: 1, runId: 14, query: Object.assign(new ReviewQueryDto(), {}) });
    const [sql, params] = query.mock.calls.find(([s]) => s.includes('jsonb_to_recordset'))!;
    expect(sql).toContain(fragment);
    expect(sql).not.toContain('automationTestCoverage');
    expect(sql).not.toMatch(/\btest_cases\b/);
    expect(params).toEqual([1, 14, JSON.stringify([1, 2, 3].map((id) => ({ id, projectId: 1 })))]);
    expect(projectCaseIds).toHaveBeenCalledWith(1, scope);
    expect(runnableDefinitions).toHaveBeenCalledWith([1, 2], scope);
    expect(result.data).toEqual([{ id: 2, refId: 'TC-2', title: 'Bad', reason: expect.any(String) }]);
    expect(result.meta.total).toBe(1);
  });

  it('returns an empty list once cases are corrected', async () => {
    const { svc } = service('manual', [1], [{ id: 1, refId: 'TC-1', title: 'Fixed', content: valid }]);
    const result = await svc.execute({ projectId: 1, runId: 14, query: new ReviewQueryDto() });
    expect(result.data).toEqual([]);
    expect(result.meta.total).toBe(0);
  });

  it('does not read definitions for a run without members', async () => {
    const { svc, runnableDefinitions } = service('manual', [], []);
    const result = await svc.execute({ projectId: 1, runId: 14, query: new ReviewQueryDto() });
    expect(runnableDefinitions).not.toHaveBeenCalled();
    expect(result.meta.total).toBe(0);
  });

  it('rejects a run outside the project', async () => {
    const { svc } = service('', [], []);
    await expect(svc.execute({ projectId: 1, runId: 99, query: new ReviewQueryDto() })).rejects.toThrow('Test run not found');
  });
});
