import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { createDatabaseOptions } from '../src/platform/database/database.config';
import { TypeOrmTransactionScopes } from '../src/platform/database/typeorm-transaction-scopes';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { Project } from '../src/test-management/domain/project.entity';
import { Folder } from '../src/test-management/domain/folder.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { TestCasePurge } from '../src/test-management/domain/trash/test-case-purge';
import { TestCaseTrashImpact } from '../src/test-management/domain/trash/test-case-trash-impact';
import { TestCaseTrasher } from '../src/test-management/domain/trash/test-case-trasher';
import { TrashSelection } from '../src/test-management/domain/trash/trash-selection';
import { GetEmbeddedScenarioStepSourceUseCase } from '../src/test-management/features/get-embedded-scenario-step-source/get-embedded-scenario-step-source.use-case';
import { GetCatalogWorkflowsUseCase } from '../src/test-management/features/get-catalog-workflows/get-catalog-workflows.use-case';
import { GetExecutionCaseContentsUseCase } from '../src/test-management/features/get-execution-case-contents/get-execution-case-contents.use-case';
import { GetExecutionCaseStatesUseCase } from '../src/test-management/features/get-execution-case-states/get-execution-case-states.use-case';
import { GetExecutionDefinitionsUseCase } from '../src/test-management/features/get-execution-definitions/get-execution-definitions.use-case';
import { GetLiveCatalogCasesUseCase } from '../src/test-management/features/get-live-catalog-cases/get-live-catalog-cases.use-case';
import { GetProjectDispatchConfigurationUseCase } from '../src/test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import { GetProjectLabelUseCase } from '../src/test-management/features/get-project-label/get-project-label.use-case';
import { GetSuiteDispatchWorkflowsUseCase } from '../src/test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import { ListEmbeddedDefinitionsUseCase } from '../src/test-management/features/list-embedded-definitions/list-embedded-definitions.use-case';
import { ListExecutionPlanTagsUseCase } from '../src/test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import { ListTrashedTestCasesUseCase } from '../src/test-management/features/list-trashed-test-cases/list-trashed-test-cases.use-case';
import { RestoreTrashedTestCasesUseCase } from '../src/test-management/features/restore-trashed-test-cases/restore-trashed-test-cases.use-case';
import { ResolveSuiteWorkflowUseCase } from '../src/test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import { ResolveTestSuiteUseCase } from '../src/test-management/features/resolve-test-suite/resolve-test-suite.use-case';
import { ExecutionCatalogFacade } from '../src/test-management/public/execution-catalog.facade';
import { TestCaseTrashParticipants } from '../src/test-management/public/test-case-trash-participants';
import { TestCaseTrashRemoval } from '../src/test-execution/domain/test-case-trash-removal.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';
import { TestRunExecution } from '../src/test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../src/test-execution/domain/test-run-item.entity';
import { TestRunConfiguredTestCase } from '../src/test-execution/domain/test-run-configured-test-case.entity';
import { TestRunAutomationConfig } from '../src/test-execution/domain/test-run-automation-config.entity';
import { TrashScope } from '../src/test-execution/domain/trash-scope';
import { ListPendingTrashScopeUseCase } from '../src/test-execution/features/list-pending-trash-scope/list-pending-trash-scope.use-case';
import { ResolveTrashScopeUseCase } from '../src/test-execution/features/resolve-trash-scope/resolve-trash-scope.use-case';
import { ExecutionTrashParticipant } from '../src/test-execution/public/execution-trash.participant';

// Needs a throwaway database; the schema is built by the real migrations.
//   TRASH_TEST_DATABASE_URL=postgres://postgres:pw@localhost:55433/trash
const databaseUrl = process.env.TRASH_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;
const actor = { id: null, sub: null };
const DAY = 86_400_000;

describePostgres('Test case Trash across Management and Execution (PostgreSQL)', () => {
  let ds: DataSource;
  let service: {
    trash: TestCaseTrasher['trash'];
    getImpact: TestCaseTrashImpact['getImpact'];
    list: (projectId: number, query: { q?: string; page?: number; limit?: number }) => ReturnType<ListTrashedTestCasesUseCase['execute']>;
    restore: (projectId: number, target: { ids?: number[]; batchId?: string }, actor: { id: number | null; sub: string | null }) => ReturnType<RestoreTrashedTestCasesUseCase['execute']>;
    resolveScope: (projectId: number, removalIds: number[], apply: boolean, actor: { id: number | null; sub: string | null }) => ReturnType<ResolveTrashScopeUseCase['execute']>;
    pendingScope: (projectId: number, caseIds: number[]) => ReturnType<ListPendingTrashScopeUseCase['execute']>;
    purge: TestCasePurge['purge'];
    purgeExpired: TestCasePurge['purgeExpired'];
    listEmbeddedStepSource: (projectId: number) => ReturnType<GetEmbeddedScenarioStepSourceUseCase['execute']>;
  };
  let projectId: number;
  let suiteId: number;
  let seq = 0;
  // The database may be reused between runs, so names must not repeat.
  const runTag = Date.now().toString(36);

  const cache = { del: async () => undefined, set: async () => undefined, get: async () => undefined } as never;

  beforeAll(async () => {
    const url = new URL(databaseUrl!);
    ds = new DataSource(createDatabaseOptions({
      host: url.hostname, port: Number(url.port), username: url.username,
      password: decodeURIComponent(url.password), database: url.pathname.slice(1),
    }));
    await ds.initialize();
    const scopes = new TypeOrmTransactionScopes(ds);
    scopes.onModuleInit();
    const catalog = new ExecutionCatalogFacade(
      new GetExecutionDefinitionsUseCase(ds, scopes),
      new GetExecutionCaseContentsUseCase(ds, scopes),
      new ListEmbeddedDefinitionsUseCase(ds, scopes),
      new ResolveTestSuiteUseCase(ds, scopes),
      new ResolveSuiteWorkflowUseCase(ds, scopes),
      new GetSuiteDispatchWorkflowsUseCase(ds, scopes),
      new GetProjectDispatchConfigurationUseCase(ds, scopes),
      new GetProjectLabelUseCase(ds, scopes),
      new ListExecutionPlanTagsUseCase(ds, scopes),
      new GetLiveCatalogCasesUseCase(ds, scopes),
      new GetCatalogWorkflowsUseCase(ds, scopes),
      new GetExecutionCaseStatesUseCase(ds, scopes),
    );
    const trashScope = new TrashScope(
      ds, ds.getRepository(TestCaseTrashRemoval), ds.getRepository(TestRunConfiguredTestCase),
      ds.getRepository(TestRunAutomationConfig), ds.getRepository(TestRunItem), ds.getRepository(TestRun), catalog, scopes,
    );
    const participants = new TestCaseTrashParticipants();
    participants.registerExecution(new ExecutionTrashParticipant(trashScope, scopes));
    const selection = new TrashSelection();
    const impact = new TestCaseTrashImpact(ds, scopes, participants, selection);
    const trasher = new TestCaseTrasher(ds, cache, scopes, participants, selection, impact);
    const purger = new TestCasePurge(ds, cache, scopes, participants);
    const lister = new ListTrashedTestCasesUseCase(ds.getRepository(TestCase));
    const restorer = new RestoreTrashedTestCasesUseCase(ds, cache, scopes, participants);
    const resolver = new ResolveTrashScopeUseCase(ds, catalog, scopes);
    const pending = new ListPendingTrashScopeUseCase(trashScope);
    const stepSource = new GetEmbeddedScenarioStepSourceUseCase(ds.getRepository(TestCase));
    service = {
      trash: (...args) => trasher.trash(...args),
      getImpact: (...args) => impact.getImpact(...args),
      list: (projectId, query) => lister.execute({ projectId, query }),
      restore: (projectId, target, actor) => restorer.execute({ projectId, target, actor }),
      resolveScope: (projectId, removalIds, apply, actor) => resolver.execute({ projectId, removalIds, apply, actor }),
      pendingScope: (projectId, caseIds) => pending.execute({ projectId, caseIds }),
      purge: (...args) => purger.purge(...args),
      purgeExpired: (...args) => purger.purgeExpired(...args),
      listEmbeddedStepSource: (projectId) => stepSource.execute({ projectId }),
    };
  });

  afterAll(async () => { if (ds?.isInitialized) await ds.destroy(); });

  beforeEach(async () => {
    seq += 1;
    const project = await ds.manager.save(Project, ds.manager.create(Project, { name: `P${runTag}${seq}`, slug: `p${runTag}${seq}` }));
    projectId = project.id;
    const suite = await ds.manager.save(TestSuite, ds.manager.create(TestSuite, { name: 'Suite', projectId }));
    suiteId = suite.id;
  });

  const makeFolder = (name: string, parentId: number | null = null) =>
    ds.manager.save(Folder, ds.manager.create(Folder, { name, projectId, testSuiteId: suiteId, parentId: parentId as number }));

  const makeCase = (folderId: number | null, extra: Partial<TestCase> = {}) => {
    seq += 1;
    return ds.manager.save(TestCase, ds.manager.create(TestCase, {
      refId: `TC-${projectId}-${seq}`, title: `Case ${seq}`, content: 'Feature: x\n  Scenario: y\n    Given z',
      projectId, folderId, ...extra,
    }));
  };

  const makeRun = async (cases: TestCase[], opts: { executions?: number; automated?: boolean } = {}) => {
    const run = await ds.manager.save(TestRun, ds.manager.create(TestRun, {
      name: `Run ${++seq}`, projectId, testSuiteId: suiteId, executionMode: opts.automated ? 'automated' : 'manual',
    } as Partial<TestRun>));
    const executionIds: number[] = [];
    for (let index = 1; index <= (opts.executions ?? 1); index++) {
      const execution = await ds.manager.save(TestRunExecution, ds.manager.create(TestRunExecution, {
        testRunId: run.id, executionIndex: index, status: 'completed',
      } as Partial<TestRunExecution>));
      executionIds.push(execution.id);
      for (const testCase of cases) {
        await ds.manager.save(TestRunItem, ds.manager.create(TestRunItem, {
          testRunId: run.id, testRunExecutionId: execution.id, testCaseId: testCase.id, tcRefId: testCase.refId,
          snapshotTitle: testCase.title, executionStatus: 'passed', notes: `note-${index}`,
        } as Partial<TestRunItem>));
      }
    }
    return { run, executionIds };
  };

  const itemsOf = (runId: number) => ds.manager.find(TestRunItem, { where: { testRunId: runId }, order: { id: 'ASC' } });

  it('trashes a case that no run uses without asking for confirmation, and hides it everywhere', async () => {
    const testCase = await makeCase(null);
    const { count } = await service.trash(projectId, [testCase.id], actor);

    expect(count).toBe(1);
    expect(await ds.manager.findOne(TestCase, { where: { id: testCase.id } })).toBeNull();
    const raw = await ds.manager.findOne(TestCase, { where: { id: testCase.id }, withDeleted: true });
    expect(raw?.deletedAt).toBeInstanceOf(Date);
    const trashed = await service.list(projectId, {});
    expect(trashed.items.map((c) => c.id)).toEqual([testCase.id]);
    expect(trashed.items[0].daysRemaining).toBe(30);
  });

  it('requires the refId when the case is in any run — even a completed one — and a count for bulk', async () => {
    const a = await makeCase(null);
    const b = await makeCase(null);
    await makeRun([a]);

    const impact = await service.getImpact(projectId, [a.id]);
    expect(impact.confirmationRequired).toBe(a.refId);
    expect(impact.confirmationKind).toBe('ref-id');

    await expect(service.trash(projectId, [a.id], actor)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.trash(projectId, [a.id], actor, 'TC-wrong')).rejects.toBeInstanceOf(ConflictException);
    expect(await ds.manager.count(TestCase, { where: { id: a.id } })).toBe(1);

    const bulk = await service.getImpact(projectId, [a.id, b.id]);
    expect(bulk.confirmationRequired).toBe('1'); // only `a` is referenced
    expect(bulk.confirmationKind).toBe('count');
    await expect(service.trash(projectId, [a.id, b.id], actor, a.refId)).rejects.toBeInstanceOf(ConflictException);
    await service.trash(projectId, [a.id, b.id], actor, '1');
    expect(await ds.manager.count(TestCase, { where: { id: In([a.id, b.id]) } })).toBe(0);
  });

  it('keeps every execution item, result and note across trash and purge (builds #1/#2 survive #3)', async () => {
    const testCase = await makeCase(null);
    const { run } = await makeRun([testCase], { executions: 2 });

    await service.trash(projectId, [testCase.id], actor, testCase.refId);
    let items = await itemsOf(run.id);
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.testCaseId === testCase.id && item.sourceDeletedAt != null)).toBe(true);

    await service.purge(projectId, [testCase.id], actor);
    expect(await ds.manager.count(TestCase, { where: { id: testCase.id }, withDeleted: true })).toBe(0);
    items = await itemsOf(run.id);
    expect(items).toHaveLength(2);
    expect(items.map((item) => item.notes)).toEqual(['note-1', 'note-2']);
    expect(items.every((item) => item.testCaseId === null && item.snapshotTitle === testCase.title && item.sourceDeletedAt != null)).toBe(true);
  });

  it('removes the case from future scope, records it, and only re-adds it after review', async () => {
    const home = await makeFolder('Scope');
    const keep = await makeCase(home.id);
    const gone = await makeCase(home.id, {
      content: 'Feature: f\n  Scenario Outline: o\n    Given I feed <food>\n    Examples:\n      | food |\n      | apple |\n      | pear |',
    });
    const { run } = await makeRun([keep, gone], { automated: true });
    await ds.manager.insert(TestRunConfiguredTestCase, [
      { testRunId: run.id, testCaseId: keep.id }, { testRunId: run.id, testCaseId: gone.id },
    ]);
    await ds.manager.insert(TestRunAutomationConfig, {
      testRunId: run.id, branch: 'main', version: 3,
      outlineSelections: [{ testCaseId: gone.id, rowIndexes: [0, 1] }],
      executionLayout: {
        planKey: 'k', planEnv: [], phases: [{ id: 'p1', name: 'P1' }],
        jobs: [
          { id: 'j-all', name: 'both', phaseId: 'p1', phase: 'P1', env: [], assignments: [{ testCaseId: keep.id }, { testCaseId: gone.id, rowIndexes: [0] }] },
          { id: 'j-only', name: 'only-gone', phaseId: 'p1', phase: 'P1', env: [], assignments: [{ testCaseId: gone.id }] },
        ],
      },
    } as never);

    await service.trash(projectId, [gone.id], actor, gone.refId);

    expect((await ds.manager.find(TestRunConfiguredTestCase, { where: { testRunId: run.id } })).map((c) => c.testCaseId)).toEqual([keep.id]);
    const config = await ds.manager.findOneOrFail(TestRunAutomationConfig, { where: { testRunId: run.id } });
    expect(config.version).toBe(4); // concurrent editors holding v3 now conflict
    expect(config.outlineSelections).toEqual([]);
    const jobs = config.executionLayout!.jobs;
    expect(jobs.find((job) => job.id === 'j-all')!.assignments).toEqual([{ testCaseId: keep.id }]);
    // Stable job id and settings survive; the emptied job stays visible for repair.
    expect(jobs.find((job) => job.id === 'j-only')!.assignments).toEqual([]);

    const restored = await service.restore(projectId, { ids: [gone.id] }, actor);
    expect(restored.pendingScope.map((r) => r.kind).sort()).toEqual(['configured', 'layout_assignment', 'layout_assignment', 'outline_selection']);
    // Restoring the case alone changes no future scope.
    expect(await ds.manager.count(TestRunConfiguredTestCase, { where: { testRunId: run.id } })).toBe(1);

    const applied = await service.resolveScope(projectId, restored.pendingScope.map((r) => r.id), true, actor);
    expect(applied.skipped).toEqual([]);
    expect(applied.applied).toBe(4);
    expect(await ds.manager.count(TestRunConfiguredTestCase, { where: { testRunId: run.id } })).toBe(2);
    const after = await ds.manager.findOneOrFail(TestRunAutomationConfig, { where: { testRunId: run.id } });
    expect(after.version).toBe(5);
    expect(after.executionLayout!.jobs.find((job) => job.id === 'j-only')!.assignments).toEqual([{ testCaseId: gone.id }]);
  });

  it('survives its folder being deleted and rebuilds the folder path on restore', async () => {
    const parent = await makeFolder('Checkout');
    const child = await makeFolder('Payments', parent.id);
    const testCase = await makeCase(child.id, { sequence: 7 });

    await service.trash(projectId, [testCase.id], actor);
    await ds.manager.delete(Folder, { id: In([parent.id, child.id]) });

    const trashed = await ds.manager.findOneOrFail(TestCase, { where: { id: testCase.id }, withDeleted: true });
    expect(trashed.folderId).toBeNull();
    expect((await service.list(projectId, {})).items[0].folderPath).toEqual(['Checkout', 'Payments']);

    const result = await service.restore(projectId, { ids: [testCase.id] }, actor);
    expect(result.restored[0].folderResult).toBe('recreated');
    const live = await ds.manager.findOneOrFail(TestCase, { where: { id: testCase.id } });
    expect(live.sequence).toBe(7);
    const folder = await ds.manager.findOneOrFail(Folder, { where: { id: live.folderId! } });
    expect(folder.name).toBe('Payments');
    expect((await ds.manager.findOneOrFail(Folder, { where: { id: folder.parentId } })).name).toBe('Checkout');
  });

  it('trashes a folder subtree with loose cases in one confirmed action and keeps history', async () => {
    const parent = await makeFolder('Billing');
    const child = await makeFolder('Invoices', parent.id);
    const inChild = await makeCase(child.id);
    const inParent = await makeCase(parent.id);
    const loose = await makeCase(null);
    const { run } = await makeRun([inChild]);

    const impact = await service.getImpact(projectId, [loose.id], [parent.id]);
    expect(impact.selectedCount).toBe(3);
    expect(impact.referenced.map((c) => c.id)).toEqual([inChild.id]);
    // Several cases are selected, so the user types the count of referenced ones.
    expect(impact.confirmationRequired).toBe('1');

    await expect(service.trash(projectId, [loose.id], actor, undefined, [parent.id])).rejects.toBeInstanceOf(ConflictException);
    expect(await ds.manager.count(Folder, { where: { projectId } })).toBe(2);

    const { count } = await service.trash(projectId, [loose.id], actor, '1', [parent.id]);
    expect(count).toBe(3);
    expect(await ds.manager.count(Folder, { where: { projectId } })).toBe(0);
    expect(await ds.manager.count(TestCase, { where: { projectId } })).toBe(0);
    expect(await ds.manager.count(TestCase, { where: { projectId }, withDeleted: true })).toBe(3);
    expect((await itemsOf(run.id))[0].testCaseId).toBe(inChild.id);

    const listed = await service.list(projectId, {});
    expect(listed.items.find((c) => c.id === inChild.id)!.folderPath).toEqual(['Billing', 'Invoices']);
    expect(listed.items.find((c) => c.id === inParent.id)!.folderPath).toEqual(['Billing']);

    const result = await service.restore(projectId, { ids: [inChild.id, inParent.id] }, actor);
    expect(result.restored.every((entry) => entry.folderResult === 'recreated')).toBe(true);
    const restoredChild = await ds.manager.findOneOrFail(TestCase, { where: { id: inChild.id } });
    const restoredParent = await ds.manager.findOneOrFail(TestCase, { where: { id: inParent.id } });
    // Both cases land in one rebuilt "Billing" folder, the child under it.
    const childFolder = await ds.manager.findOneOrFail(Folder, { where: { id: restoredChild.folderId! } });
    expect(childFolder.parentId).toBe(restoredParent.folderId);
  });

  it('restores a whole bulk delete together by batch id (Undo)', async () => {
    const cases = [await makeCase(null), await makeCase(null), await makeCase(null)];
    const { trashBatchId } = await service.trash(projectId, cases.map((c) => c.id), actor);
    expect(await ds.manager.count(TestCase, { where: { projectId } })).toBe(0);

    const result = await service.restore(projectId, { batchId: trashBatchId }, actor);
    expect(result.restored).toHaveLength(3);
    expect(await ds.manager.count(TestCase, { where: { projectId } })).toBe(3);
  });

  it('flags embedded scenarios that other cases call', async () => {
    const embedded = await makeCase(null, { isEmbedded: true, title: 'Login as admin' });
    const caller = await makeCase(null, { content: 'Feature: f\n  Scenario: s\n    Given call("Login as admin")' });

    const impact = await service.getImpact(projectId, [embedded.id]);
    expect(impact.referenced).toHaveLength(1);
    expect(impact.referenced[0].usedByCases.map((c) => c.id)).toEqual([caller.id]);
    await expect(service.trash(projectId, [embedded.id], actor)).rejects.toBeInstanceOf(ConflictException);
  });

  it('still offers trashed embedded scenarios to run screens, live ones last', async () => {
    const trashed = await makeCase(null, { isEmbedded: true, title: 'Shared login' });
    const live = await makeCase(null, { isEmbedded: true, title: 'Shared login', content: 'live version' });
    await service.trash(projectId, [trashed.id], actor);

    const source = await service.listEmbeddedStepSource(projectId);

    expect(source.map((entry) => entry.deletedAt != null)).toEqual([true, false]);
    expect(source[1].content).toBe('live version');
    expect(live.id).toBeGreaterThan(0);
  });

  it('purges only cases past the 30-day retention', async () => {
    const old = await makeCase(null);
    const recent = await makeCase(null);
    await service.trash(projectId, [old.id, recent.id], actor);
    await ds.query('UPDATE test_cases SET "deletedAt" = $2 WHERE id = $1', [old.id, new Date(Date.now() - 31 * DAY)]);
    await ds.query('UPDATE test_cases SET "deletedAt" = $2 WHERE id = $1', [recent.id, new Date(Date.now() - 29 * DAY)]);

    expect(await service.purgeExpired()).toBe(1);
    expect(await ds.manager.count(TestCase, { where: { id: old.id }, withDeleted: true })).toBe(0);
    expect(await ds.manager.count(TestCase, { where: { id: recent.id }, withDeleted: true })).toBe(1);
  });

  it('never touches another project\'s cases', async () => {
    const mine = await makeCase(null);
    const other = await ds.manager.save(Project, ds.manager.create(Project, { name: `Other${runTag}${++seq}`, slug: `other${runTag}${seq}` }));
    await expect(service.trash(other.id, [mine.id], actor)).rejects.toThrow(/not found/i);
    expect(await ds.manager.count(TestCase, { where: { id: mine.id } })).toBe(1);
  });

  it('re-adds scope only where it still fits, reporting what it skipped', async () => {
    const home = await makeFolder('Scope2');
    const testCase = await makeCase(home.id);
    const { run } = await makeRun([testCase], { automated: true });
    await ds.manager.insert(TestRunConfiguredTestCase, { testRunId: run.id, testCaseId: testCase.id });
    await ds.manager.insert(TestRunAutomationConfig, {
      testRunId: run.id, branch: 'main', version: 1, outlineSelections: [],
      executionLayout: {
        planKey: 'k', planEnv: [], phases: [{ id: 'p1', name: 'P1' }],
        jobs: [{ id: 'j1', name: 'Job 1', phaseId: 'p1', phase: 'P1', env: [], assignments: [{ testCaseId: testCase.id }] }],
      },
    } as never);

    await service.trash(projectId, [testCase.id], actor, testCase.refId);
    // The folder is deleted while the case is in Trash, so it comes back at the project root,
    // outside the run's suite, and the job disappears too.
    await ds.manager.delete(Folder, { id: home.id });
    const restored = await service.restore(projectId, { ids: [testCase.id] }, actor);
    expect(restored.restored[0].folderResult).toBe('recreated'); // the path is rebuilt in the same suite
    const rebuilt = await ds.manager.findOneOrFail(TestCase, { where: { id: testCase.id } });
    expect(rebuilt.folderId).not.toBeNull();

    await ds.manager.update(TestRunAutomationConfig, { testRunId: run.id }, { executionLayout: { planKey: 'k', planEnv: [], phases: [], jobs: [] } } as never);
    const byKind = Object.fromEntries(restored.pendingScope.map((r) => [r.kind, r.id]));

    // Only the layout row is chosen: the case is not in the next build, and the job is gone.
    const first = await service.resolveScope(projectId, [byKind.layout_assignment], true, actor);
    expect(first.applied).toBe(0);
    expect(first.skipped[0].reason).toMatch(/next build first/i);

    const second = await service.resolveScope(projectId, [byKind.configured], true, actor);
    expect(second).toEqual({ applied: 1, skipped: [] });
    // Rows are consumed either way, so nothing is left to ask about.
    expect(await service.pendingScope(projectId, [testCase.id])).toEqual([]);
  });

  it('refuses to re-add a case that is outside the run\'s suite', async () => {
    const home = await makeFolder('Scope3');
    const testCase = await makeCase(home.id);
    const { run } = await makeRun([testCase], { automated: true });
    await ds.manager.insert(TestRunConfiguredTestCase, { testRunId: run.id, testCaseId: testCase.id });
    await service.trash(projectId, [testCase.id], actor, testCase.refId);
    const restored = await service.restore(projectId, { ids: [testCase.id] }, actor);
    await ds.manager.update(TestCase, { id: testCase.id }, { folderId: null });

    const result = await service.resolveScope(projectId, restored.pendingScope.map((r) => r.id), true, actor);
    expect(result.applied).toBe(0);
    expect(result.skipped[0].reason).toMatch(/test suite/i);
    expect(await ds.manager.count(TestRunConfiguredTestCase, { where: { testRunId: run.id } })).toBe(0);
  });

  it('trashes and restores a few hundred cases in a handful of queries', async () => {
    const folders = [await makeFolder('Bulk A'), await makeFolder('Bulk B'), await makeFolder('Bulk C')];
    const rows = Array.from({ length: 300 }, (_, index) => {
      seq += 1;
      return {
        refId: `TC-${projectId}-b${seq}`, title: `Bulk ${index}`, content: 'Feature: x', projectId,
        folderId: folders[index % 3].id,
      };
    });
    await ds.manager.insert(TestCase, rows);
    const ids = (await ds.manager.find(TestCase, { where: { projectId }, select: ['id'] })).map((c) => c.id);

    let queries = 0;
    const original = ds.logger;
    (ds as { logger: unknown }).logger = {
      logQuery: () => { queries += 1; }, logQueryError: () => undefined, logQuerySlow: () => undefined,
      logSchemaBuild: () => undefined, logMigration: () => undefined, log: () => undefined,
    };
    try {
      const startedAt = Date.now();
      await service.trash(projectId, ids, actor);
      const trashQueries = queries;
      queries = 0;
      await service.restore(projectId, { ids }, actor);
      const restoreQueries = queries;

      // Per-case work would be 300+ queries each; per-folder work is a few dozen at most.
      expect(trashQueries).toBeLessThan(40);
      expect(restoreQueries).toBeLessThan(40);
      expect(Date.now() - startedAt).toBeLessThan(5000);
    } finally {
      (ds as { logger: unknown }).logger = original;
    }
    expect(await ds.manager.count(TestCase, { where: { projectId } })).toBe(300);
  });

  // Keep last: it reverts and re-applies the migration under the other tests' data.
  it('reverts and re-applies the migration cleanly', async () => {
    const live = await makeCase(null);
    const { run } = await makeRun([live]);

    // The trash migration plus the follow-up index migration.
    await ds.undoLastMigration();
    await ds.undoLastMigration();
    try {
      const columns = await ds.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'test_cases' AND column_name = 'deletedAt'`);
      expect(columns).toHaveLength(0);
      // Live data survives the revert (read raw: the entity knows the dropped column), and the old cascade is back.
      const items = await ds.query('SELECT "testCaseId" FROM test_run_items WHERE "testRunId" = $1', [run.id]);
      expect(items.map((item: { testCaseId: number }) => item.testCaseId)).toEqual([live.id]);
      const [{ confdeltype }] = await ds.query(
        `SELECT confdeltype FROM pg_constraint WHERE conname = 'FK_test_run_items_testCase'`,
      );
      expect(confdeltype).toBe('c');
    } finally {
      await ds.runMigrations();
    }

    const [{ confdeltype: after }] = await ds.query(
      `SELECT confdeltype FROM pg_constraint WHERE conname = 'FK_test_run_items_testCase'`,
    );
    expect(after).toBe('n');
    expect(await service.list(projectId, {})).toEqual({ items: [], total: 0 });
  });
});
