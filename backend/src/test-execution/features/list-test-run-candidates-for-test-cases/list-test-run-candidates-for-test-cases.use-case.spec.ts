import { BadRequestException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { ListTestRunCandidatesForTestCasesUseCase } from './list-test-run-candidates-for-test-cases.use-case';

function setup(cases: Array<Record<string, unknown>>, runs: Array<Record<string, unknown>> = []) {
  const qb: Record<string, any> = {};
  for (const method of ['where', 'andWhere', 'orderBy', 'take']) qb[method] = vi.fn().mockReturnValue(qb);
  qb.getMany = vi.fn().mockResolvedValue(runs);
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('test_run_items')) return [{ runId: '1', testCaseId: '6' }, { runId: '1', testCaseId: 5 }];
    if (sql.includes('test_run_configured_test_cases')) return [{ runId: 2, testCaseId: '6' }];
    return [];
  });
  const runRepo = { createQueryBuilder: vi.fn().mockReturnValue(qb), manager: { query } };
  const catalog = { snapshots: vi.fn().mockResolvedValue(cases) };
  return { qb, query, catalog, useCase: new ListTestRunCandidatesForTestCasesUseCase(runRepo as never, catalog as never) };
}

const caseOf = (id: number, extra: Record<string, unknown> = {}) => ({
  id, projectId: 10, isEmbedded: false, folder: { testSuiteId: 2 }, ...extra,
});
const updatedAt = new Date('2026-01-01T00:00:00Z');

describe('ListTestRunCandidatesForTestCasesUseCase', () => {
  it('scopes to project and suite and excludes runs holding every selected case', async () => {
    const { qb, useCase } = setup([caseOf(5), caseOf(6)], []);

    await useCase.execute({ projectId: 10, testCaseIds: [6, 5] });

    expect(qb.where).toHaveBeenCalledWith('run.projectId = :projectId', { projectId: 10 });
    expect(qb.andWhere).toHaveBeenCalledWith('run.testSuiteId = :testSuiteId', { testSuiteId: 2 });
    const calls = qb.andWhere.mock.calls as Array<[string, Record<string, unknown>?]>;
    expect(calls.some(([clause]) => clause.includes(`executionMode = 'manual' AND run.status = 'completed'`))).toBe(true);
    const counted = calls.filter(([clause]) => clause.includes('>= :total'));
    expect(counted).toHaveLength(2);
    for (const [, params] of counted) expect(params).toEqual({ testCaseIds: [5, 6], total: 2 });
    expect(qb.take).toHaveBeenCalledWith(50);
  });

  it('reports which selected cases each manual and automated run already holds', async () => {
    const { useCase } = setup([caseOf(5), caseOf(6), caseOf(7)], [
      { id: 1, name: 'Manual', executionMode: 'manual', status: 'in_progress', updatedAt },
      { id: 2, name: 'Nightly', executionMode: 'automated', status: 'active', updatedAt },
      { id: 3, name: 'Empty', executionMode: 'automated', status: 'active', updatedAt },
    ]);

    const result = await useCase.execute({ projectId: 10, testCaseIds: [5, 6, 7] });

    expect(result.testSuiteId).toBe(2);
    expect(result.eligibleTestCaseIds).toEqual([5, 6, 7]);
    expect(result.runs.map((run) => [run.id, run.alreadyInRunTestCaseIds, run.alreadyInRunCount])).toEqual([
      [1, [5, 6], 2],
      [2, [6], 1],
      [3, [], 0],
    ]);
  });

  it('skips the membership queries when no runs match', async () => {
    const { query, useCase } = setup([caseOf(5)], []);

    expect((await useCase.execute({ projectId: 10, testCaseIds: [5] })).runs).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('dedupes the input ids', async () => {
    const { catalog, qb, useCase } = setup([caseOf(5)], []);

    await useCase.execute({ projectId: 10, testCaseIds: [5, 5, 5] });

    expect(catalog.snapshots).toHaveBeenCalledWith([5]);
    expect((qb.andWhere.mock.calls as unknown[][]).some((call) => (call[1] as any)?.total === 1)).toBe(true);
  });

  it('returns embedded cases as excluded and does not count them', async () => {
    const { qb, useCase } = setup([caseOf(5), caseOf(6, { isEmbedded: true })], []);

    const result = await useCase.execute({ projectId: 10, testCaseIds: [5, 6] });

    expect(result.excludedTestCaseIds).toEqual([6]);
    expect(result.eligibleTestCaseIds).toEqual([5]);
    expect((qb.andWhere.mock.calls as unknown[][]).some((call) => (call[1] as any)?.total === 1)).toBe(true);
  });

  it('returns no runs without querying when every case is embedded', async () => {
    const { qb, useCase } = setup([caseOf(5, { isEmbedded: true })]);

    expect(await useCase.execute({ projectId: 10, testCaseIds: [5] })).toEqual({
      testSuiteId: null, eligibleTestCaseIds: [], excludedTestCaseIds: [5], runs: [],
    });
    expect(qb.getMany).not.toHaveBeenCalled();
  });

  it('rejects cases from two suites', async () => {
    const { useCase } = setup([caseOf(5), caseOf(6, { folder: { testSuiteId: 3 } })]);

    await expect(useCase.execute({ projectId: 10, testCaseIds: [5, 6] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a case outside any suite', async () => {
    const { useCase } = setup([caseOf(5), caseOf(6, { folder: null })]);

    await expect(useCase.execute({ projectId: 10, testCaseIds: [5, 6] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an unknown id', async () => {
    const { useCase } = setup([caseOf(5)]);

    await expect(useCase.execute({ projectId: 10, testCaseIds: [5, 9] })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a case from another project', async () => {
    const { useCase } = setup([caseOf(5, { projectId: 11 })]);

    await expect(useCase.execute({ projectId: 10, testCaseIds: [5] })).rejects.toBeInstanceOf(BadRequestException);
  });
});
