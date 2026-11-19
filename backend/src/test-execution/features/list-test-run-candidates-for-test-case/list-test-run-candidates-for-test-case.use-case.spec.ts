import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ListTestRunCandidatesForTestCaseUseCase } from './list-test-run-candidates-for-test-case.use-case';

function setup(testCase: Record<string, unknown> | undefined, runs: Array<Record<string, unknown>> = []) {
  const qb: Record<string, any> = {};
  for (const method of ['where', 'andWhere', 'orderBy', 'take']) qb[method] = vi.fn().mockReturnValue(qb);
  qb.getMany = vi.fn().mockResolvedValue(runs);
  const runRepo = { createQueryBuilder: vi.fn().mockReturnValue(qb) };
  const catalog = { snapshots: vi.fn().mockResolvedValue(testCase ? [testCase] : []) };
  return { qb, useCase: new ListTestRunCandidatesForTestCaseUseCase(runRepo as never, catalog as never) };
}

const testCase = { id: 5, projectId: 10, isEmbedded: false, folder: { testSuiteId: 2 } };

describe('ListTestRunCandidatesForTestCaseUseCase', () => {
  it('scopes candidates to the case suite and excludes runs that already hold it', async () => {
    const updatedAt = new Date('2026-01-01T00:00:00Z');
    const { qb, useCase } = setup(testCase, [
      { id: 1, name: 'Manual', executionMode: 'manual', status: 'in_progress', updatedAt, extra: 'dropped' },
    ]);

    const result = await useCase.execute({ testCaseId: 5 });

    expect(result).toEqual([{ id: 1, name: 'Manual', executionMode: 'manual', status: 'in_progress', updatedAt }]);
    expect(qb.where).toHaveBeenCalledWith('run.projectId = :projectId', { projectId: 10 });
    expect(qb.andWhere).toHaveBeenCalledWith('run.testSuiteId = :testSuiteId', { testSuiteId: 2 });
    const clauses = qb.andWhere.mock.calls.map((call: unknown[]) => String(call[0]));
    expect(clauses.some((clause: string) => clause.includes(`executionMode = 'manual' AND run.status = 'completed'`))).toBe(true);
    expect(clauses.some((clause: string) => clause.includes('test_run_items'))).toBe(true);
    expect(clauses.some((clause: string) => clause.includes('test_run_configured_test_cases'))).toBe(true);
    expect(qb.take).toHaveBeenCalledWith(50);
  });

  it('offers nothing for an embedded case', async () => {
    const { qb, useCase } = setup({ ...testCase, isEmbedded: true });

    expect(await useCase.execute({ testCaseId: 5 })).toEqual([]);
    expect(qb.getMany).not.toHaveBeenCalled();
  });

  it('404s for an unknown case', async () => {
    const { useCase } = setup(undefined);

    await expect(useCase.execute({ testCaseId: 5 })).rejects.toThrow(NotFoundException);
  });
});
