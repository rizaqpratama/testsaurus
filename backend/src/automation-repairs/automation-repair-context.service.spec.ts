import { describe, it, expect, vi } from 'vitest';
import {
  AutomationRepairContextService,
  repairHash,
  boundRepairSources,
  caseExpectationContent,
} from './automation-repair-context.service';
const failure = {
  itemId: 1,
  refId: 'TC-1',
  title: 'Loads',
  steps: ['Then loaded'],
  background: null,
  outlineIndex: null,
} as any;
function fixture(history: any[] = []) {
  const query: any = {
    innerJoinAndSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getMany: vi.fn().mockResolvedValue(history),
  };
  const executionQuery = {
    ...query,
    getMany: vi.fn().mockResolvedValue(history.map((h) => h.execution)),
  };
  const run = { id: 116, projectId: 1, repairContext: null };
  const update = vi.fn();
  const expectFind = vi.fn().mockResolvedValue([]);
  const db = {
    getRepository: (entity: any) =>
      entity.name === 'TestRun'
        ? { findOneBy: async () => run, findOne: async () => run, update }
        : entity.name === 'AutomationRepairExpectation'
          ? { find: expectFind }
          : entity.name === 'TestRunExecution'
            ? { createQueryBuilder: () => executionQuery }
            : { createQueryBuilder: () => query },
  };
  const knowledge = {
    findOne: vi.fn().mockResolvedValue({
      id: 3,
      name: 'Contract',
      projectId: 1,
      indexedAt: new Date(),
      sourceUrl: null,
    }),
    getContent: vi.fn().mockResolvedValue({ content: 'Expected behavior' }),
  };
  const service = new AutomationRepairContextService(
    db as never,
    knowledge as never,
    {
      getUserProjectRoles: async () => [{ scopes: ['READ_PRODUCT_KNOWLEDGE'] }],
    } as never,
  );
  const execution = {
    id: 10,
    testRunId: 116,
    executionIndex: 10,
    githubRepoOwner: 'qa',
    githubRepoName: 'repo',
    githubWorkflowFile: 'ci.yml',
    configurationVersion: 1,
    commit: 'a'.repeat(40),
    jobPlanYaml: 'same-plan',
    createdAt: new Date(),
  } as any;
  return {
    service,
    knowledge,
    run,
    update,
    query,
    executionQuery,
    expectFind,
    execution,
  };
}
describe('Bounded expectation sources', () => {
  it('marks omitted or truncated intent and never silently supplies an incomplete requirement', () => {
    const sources = Array.from({ length: 20 }, (_, i) => ({
      id: `case:${i}`,
      kind: 'case' as const,
      itemIds: [i],
      title: 'Fixture',
      content: 'x'.repeat(30000),
      contentHash: 'full-content-hash',
      recordedAt: '2026-10-14',
    }));
    const manifest = boundRepairSources({
      protocolVersion: 2,
      context: null,
      sources,
      comparisons: [],
      limitations: [],
    });
    expect(
      manifest.sources.reduce((sum, s) => sum + s.content.length, 0),
    ).toBeLessThanOrEqual(300000);
    expect(manifest.sources[0]).toMatchObject({
      truncated: true,
      contentHash: 'full-content-hash',
    });
    expect(manifest.limitations.some((m) => m.includes('omitted'))).toBe(true);
  });
});
describe('Repair context and comparable history', () => {
  it('supplies exact Gherkin quotations without JSON escape artifacts', async () => {
    const f = fixture();
    const quoted = {
      ...failure,
      steps: [{ text: 'Then the report "Untitled view" is selected' }],
    };
    const manifest = await f.service.build(
      f.run as any,
      f.execution,
      [quoted],
      'qa/repo',
    );
    expect(manifest.sources[0].content).toContain(
      'Then the report "Untitled view" is selected',
    );
    expect(manifest.sources[0].contentHash).toBe(
      repairHash(manifest.sources[0].content),
    );
  });
  it('pins selected source text and detects content changes', async () => {
    const f = fixture();
    const saved = await f.service.save(
      116,
      { label: 'CRM', applicability: 'v3', documentIds: [3] },
      { id: 2 },
    );
    expect(saved.context.sources[0].contentHash).toBe(
      repairHash('Expected behavior'),
    );
    f.knowledge.getContent.mockResolvedValue({ content: 'Changed behavior' });
    expect(await f.service.check(saved.context, 1)).toEqual([
      expect.stringMatching(/changed/),
    ]);
  });
  it('holds references pinned for another repository', async () => {
    const f = fixture();
    const saved = await f.service.save(
      116,
      { label: 'CRM', applicability: 'v3', documentIds: [3] },
      { id: 2 },
    );
    expect(
      await f.service.check(
        { ...saved.context, repository: 'qa/other' },
        1,
        'qa/repo',
      ),
    ).toEqual([expect.stringMatching(/repository/)]);
  });
  it('rejects cross-project documents', async () => {
    const f = fixture();
    f.knowledge.findOne.mockResolvedValue({ id: 3, projectId: 2 } as never);
    await expect(
      f.service.save(
        116,
        { label: '', applicability: '', documentIds: [3] },
        { id: 2 },
      ),
    ).rejects.toThrow(/another project/);
  });
  it('checks API-key read capability as well as owner roles', async () => {
    const f = fixture();
    await expect(
      f.service.save(
        116,
        { label: '', applicability: '', documentIds: [3] },
        { id: 2 },
        ['WRITE_TEST_RUNS'],
      ),
    ).rejects.toThrow(/read access/);
  });
  it('excludes later builds and unfinished results in its query', async () => {
    const f = fixture([{ execution: { id: 9 }, executionStatus: 'failed' }]);
    await f.service.build(f.run as any, f.execution, [failure], 'qa/repo');
    expect(f.query.andWhere).toHaveBeenCalledWith(
      'execution.executionIndex < :index',
      { index: 10 },
    );
    expect(f.query.andWhere).toHaveBeenCalledWith(
      'execution.finishedAt IS NOT NULL',
    );
    expect(f.executionQuery.take).toHaveBeenCalledWith(30);
    expect(f.query.andWhere).toHaveBeenCalledWith(
      'execution.id IN (:...historyIds)',
      { historyIds: [9] },
    );
    expect(f.query.andWhere).toHaveBeenCalledWith(
      'item.outlineIdx IS NOT DISTINCT FROM :outlineIndex',
      { outlineIndex: null },
    );
  });
  it('compares matching automation context without claiming product equivalence', async () => {
    const old = fixture().execution;
    const f = fixture([
      {
        executionStatus: 'passed',
        snapshotTitle: failure.title,
        snapshotStepsList: failure.steps,
        snapshotBackground: null,
        outlineIdx: null,
        execution: { ...old, id: 9, commit: 'b'.repeat(40) },
      },
    ]);
    const comparison = (
      await f.service.build(f.run as any, f.execution, [failure], 'qa/repo')
    ).comparisons[0];
    expect(comparison).toMatchObject({
      comparable: true,
      lastPassingExecutionId: 9,
      differences: ['Automation SHA changed'],
    });
    expect(comparison.missing).toContain(
      'Product release identity is unavailable',
    );
  });
  it('marks changed expectations as a partial comparison', async () => {
    const f = fixture([
      {
        executionStatus: 'passed',
        snapshotTitle: 'Different intent',
        execution: fixture().execution,
      },
    ]);
    expect(
      (await f.service.build(f.run as any, f.execution, [failure], 'qa/repo'))
        .comparisons[0],
    ).toMatchObject({
      comparable: false,
      differences: expect.arrayContaining(['Case expectations changed']),
    });
  });
  it('queries reusable expectations with the exact run, repository and expectation revision', async () => {
    const f = fixture();
    await f.service.build(f.run as any, f.execution, [failure], 'qa/repo');
    expect(f.expectFind).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          projectId: 1,
          testRunId: 116,
          repository: 'qa/repo',
          refId: 'TC-1',
          contextRevision: 'none',
          caseHash: repairHash(caseExpectationContent(failure)),
          reusable: true,
        },
      }),
    );
  });
});
