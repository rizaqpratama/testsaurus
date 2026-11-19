import { createRequire } from 'node:module';
import path from 'node:path';
import { DataSource } from 'typeorm';
import type { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../src/platform/database/database.config';
import type { TypeOrmTransactionScopes } from '../src/platform/database/typeorm-transaction-scopes';
import type { Folder } from '../src/test-management/domain/folder.entity';
import type { Project } from '../src/test-management/domain/project.entity';
import type { Tag } from '../src/test-management/domain/tag.entity';
import type { TestCaseMetadata } from '../src/test-management/domain/test-case-metadata.entity';
import type { TestCase } from '../src/test-management/domain/test-case.entity';
import type { TestSuiteWorkflow } from '../src/test-management/domain/test-suite-workflow.entity';
import type { TestSuite } from '../src/test-management/domain/test-suite.entity';
import type { CreateSuiteWorkflowUseCase } from '../src/test-management/features/create-suite-workflow/create-suite-workflow.use-case';
import type { DeleteTestSuiteUseCase } from '../src/test-management/features/delete-test-suite/delete-test-suite.use-case';
import type { GetExecutionCaseStatesUseCase } from '../src/test-management/features/get-execution-case-states/get-execution-case-states.use-case';
import type { GetCatalogWorkflowsUseCase } from '../src/test-management/features/get-catalog-workflows/get-catalog-workflows.use-case';
import type { GetExecutionCaseContentsUseCase } from '../src/test-management/features/get-execution-case-contents/get-execution-case-contents.use-case';
import type { GetExecutionDefinitionsUseCase } from '../src/test-management/features/get-execution-definitions/get-execution-definitions.use-case';
import type { GetLiveCatalogCasesUseCase } from '../src/test-management/features/get-live-catalog-cases/get-live-catalog-cases.use-case';
import type { GetProjectDispatchConfigurationUseCase } from '../src/test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import type { GetProjectLabelUseCase } from '../src/test-management/features/get-project-label/get-project-label.use-case';
import type { GetSuiteDispatchWorkflowsUseCase } from '../src/test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import type { ListEmbeddedDefinitionsUseCase } from '../src/test-management/features/list-embedded-definitions/list-embedded-definitions.use-case';
import type { ListExecutionPlanTagsUseCase } from '../src/test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import type { ResolveSuiteWorkflowUseCase } from '../src/test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import type { ResolveTestSuiteUseCase } from '../src/test-management/features/resolve-test-suite/resolve-test-suite.use-case';
import type { UpdateSuiteWorkflowUseCase } from '../src/test-management/features/update-suite-workflow/update-suite-workflow.use-case';
import type { ExecutionCatalogFacade } from '../src/test-management/public/execution-catalog.facade';
import { COUNT_SCANNED_CANDIDATES_QUERY, STALE_TEST_CASES_QUERY } from './fixtures/legacy-automation-health-query';

// Only the disposable migration harness supplies this URL (a separate empty database).
const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Catalog public contracts (PostgreSQL)', () => {
  const load = (module: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', module));
  let production: {
    GetCatalogWorkflowsUseCase: typeof GetCatalogWorkflowsUseCase;
    GetExecutionCaseStatesUseCase: typeof GetExecutionCaseStatesUseCase;
    GetLiveCatalogCasesUseCase: typeof GetLiveCatalogCasesUseCase;
    TestCaseMetadata: typeof TestCaseMetadata;
    GetProjectLabelUseCase: typeof GetProjectLabelUseCase;
    GetExecutionDefinitionsUseCase: typeof GetExecutionDefinitionsUseCase;
    GetExecutionCaseContentsUseCase: typeof GetExecutionCaseContentsUseCase;
    ListEmbeddedDefinitionsUseCase: typeof ListEmbeddedDefinitionsUseCase;
    ResolveTestSuiteUseCase: typeof ResolveTestSuiteUseCase;
    ResolveSuiteWorkflowUseCase: typeof ResolveSuiteWorkflowUseCase;
    GetSuiteDispatchWorkflowsUseCase: typeof GetSuiteDispatchWorkflowsUseCase;
    GetProjectDispatchConfigurationUseCase: typeof GetProjectDispatchConfigurationUseCase;
    ListExecutionPlanTagsUseCase: typeof ListExecutionPlanTagsUseCase;
    DATABASE_ENTITIES: typeof DATABASE_ENTITIES;
    DATABASE_MIGRATIONS: typeof DATABASE_MIGRATIONS;
    TypeOrmTransactionScopes: typeof TypeOrmTransactionScopes;
    ExecutionCatalogFacade: typeof ExecutionCatalogFacade;
    Project: typeof Project;
    Folder: typeof Folder;
    Tag: typeof Tag;
    TestCase: typeof TestCase;
    TestSuite: typeof TestSuite;
    TestSuiteWorkflow: typeof TestSuiteWorkflow;
    CreateSuiteWorkflowUseCase: typeof CreateSuiteWorkflowUseCase;
    UpdateSuiteWorkflowUseCase: typeof UpdateSuiteWorkflowUseCase;
    DeleteTestSuiteUseCase: typeof DeleteTestSuiteUseCase;
  };
  let source: DataSource;
  let scopes: TypeOrmTransactionScopes;
  let catalog: ExecutionCatalogFacade;
  let project: Project;
  let suite: TestSuite;
  let testCase: TestCase;
  let workflow: TestSuiteWorkflow;

  beforeAll(async () => {
    production = {
      GetCatalogWorkflowsUseCase: load('test-management/features/get-catalog-workflows/get-catalog-workflows.use-case').GetCatalogWorkflowsUseCase,
      GetExecutionCaseStatesUseCase: load('test-management/features/get-execution-case-states/get-execution-case-states.use-case').GetExecutionCaseStatesUseCase,
      GetLiveCatalogCasesUseCase: load('test-management/features/get-live-catalog-cases/get-live-catalog-cases.use-case').GetLiveCatalogCasesUseCase,
      TestCaseMetadata: load('test-management/domain/test-case-metadata.entity').TestCaseMetadata,
      GetProjectLabelUseCase: load('test-management/features/get-project-label/get-project-label.use-case').GetProjectLabelUseCase,
      GetExecutionDefinitionsUseCase: load('test-management/features/get-execution-definitions/get-execution-definitions.use-case').GetExecutionDefinitionsUseCase,
      GetExecutionCaseContentsUseCase: load('test-management/features/get-execution-case-contents/get-execution-case-contents.use-case').GetExecutionCaseContentsUseCase,
      ListEmbeddedDefinitionsUseCase: load('test-management/features/list-embedded-definitions/list-embedded-definitions.use-case').ListEmbeddedDefinitionsUseCase,
      ResolveTestSuiteUseCase: load('test-management/features/resolve-test-suite/resolve-test-suite.use-case').ResolveTestSuiteUseCase,
      ResolveSuiteWorkflowUseCase: load('test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case').ResolveSuiteWorkflowUseCase,
      GetSuiteDispatchWorkflowsUseCase: load('test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case').GetSuiteDispatchWorkflowsUseCase,
      GetProjectDispatchConfigurationUseCase: load('test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case').GetProjectDispatchConfigurationUseCase,
      ListExecutionPlanTagsUseCase: load('test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case').ListExecutionPlanTagsUseCase,
      DATABASE_ENTITIES: load('platform/database/database.config').DATABASE_ENTITIES,
      DATABASE_MIGRATIONS: load('platform/database/database.config').DATABASE_MIGRATIONS,
      TypeOrmTransactionScopes: load('platform/database/typeorm-transaction-scopes').TypeOrmTransactionScopes,
      ExecutionCatalogFacade: load('test-management/public/execution-catalog.facade').ExecutionCatalogFacade,
      Project: load('test-management/domain/project.entity').Project,
      Folder: load('test-management/domain/folder.entity').Folder,
      Tag: load('test-management/domain/tag.entity').Tag,
      TestCase: load('test-management/domain/test-case.entity').TestCase,
      TestSuite: load('test-management/domain/test-suite.entity').TestSuite,
      TestSuiteWorkflow: load('test-management/domain/test-suite-workflow.entity').TestSuiteWorkflow,
      CreateSuiteWorkflowUseCase: load('test-management/features/create-suite-workflow/create-suite-workflow.use-case').CreateSuiteWorkflowUseCase,
      UpdateSuiteWorkflowUseCase: load('test-management/features/update-suite-workflow/update-suite-workflow.use-case').UpdateSuiteWorkflowUseCase,
      DeleteTestSuiteUseCase: load('test-management/features/delete-test-suite/delete-test-suite.use-case').DeleteTestSuiteUseCase,
    };
    source = new DataSource({ type: 'postgres', url, entities: production.DATABASE_ENTITIES,
      migrations: production.DATABASE_MIGRATIONS, migrationsRun: true, synchronize: false });
    await source.initialize();
    scopes = new production.TypeOrmTransactionScopes(source);
    scopes.onModuleInit();
    catalog = new production.ExecutionCatalogFacade(
      new production.GetExecutionDefinitionsUseCase(source, scopes),
      new production.GetExecutionCaseContentsUseCase(source, scopes),
      new production.ListEmbeddedDefinitionsUseCase(source, scopes),
      new production.ResolveTestSuiteUseCase(source, scopes),
      new production.ResolveSuiteWorkflowUseCase(source, scopes),
      new production.GetSuiteDispatchWorkflowsUseCase(source, scopes),
      new production.GetProjectDispatchConfigurationUseCase(source, scopes),
      new production.GetProjectLabelUseCase(source, scopes),
      new production.ListExecutionPlanTagsUseCase(source, scopes),
      new production.GetLiveCatalogCasesUseCase(source, scopes),
      new production.GetCatalogWorkflowsUseCase(source, scopes),
      new production.GetExecutionCaseStatesUseCase(source, scopes)
    );
    project = await source.getRepository(production.Project).save({ name: 'Catalog contract', slug: 'catalog-contract', githubRepoOwner: 'catalog-owner' });
    suite = await source.getRepository(production.TestSuite).save({ name: 'Suite', projectId: project.id, isDefault: true });
    let parent: Folder | undefined;
    for (let depth = 0; depth < 5; depth++) {
      parent = await source.getRepository(production.Folder).save({ name: `Level ${depth}`, projectId: project.id, testSuiteId: suite.id,
        parentId: parent?.id, background: depth === 2 ? 'Given inherited background' : '' });
    }
    const tag = await source.getRepository(production.Tag).save({ name: 'Smoke', color: '#123456', projectId: project.id });
    testCase = await source.getRepository(production.TestCase).save({ title: 'Case', refId: 'CAT-1', content: 'Scenario: Case\n  Given a case',
      projectId: project.id, folderId: parent!.id, tags: [tag] });
    workflow = await source.getRepository(production.TestSuiteWorkflow).save({ suiteId: suite.id, name: 'Pipeline', workflowFile: '.github/workflows/test.yml', githubRepoName: 'automation', defaultBranch: 'main' });
  });
  afterAll(async () => { scopes?.onModuleDestroy(); if (source?.isInitialized) await source.destroy(); });

  it('preserves live relation JSON exactly while returning plain case/folder projections', async () => {
    for (const depth of [0, 2] as const) {
      const original = await source.getRepository(production.TestCase).findOne({ where: { id: testCase.id },
        relations: depth === 2 ? ['folder', 'folder.parent', 'folder.parent.parent'] : ['folder'] });
      const [plain] = await catalog.liveDefinitions([testCase.id], depth);
      expect(JSON.parse(JSON.stringify(plain))).toEqual(JSON.parse(JSON.stringify(original)));
      expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(plain.folder!)).toBe(Object.prototype);
    }
    expect(await catalog.liveDefinitions([-1])).toEqual([]);
    expect(await catalog.workflowDefinitions([workflow.id])).toEqual([await catalog.workflow(workflow.id)]);
  });

  it('resolves executable items and live catalog data in one snapshot without changing frozen content', async () => {
    const Run = load('test-runs/test-run.entity').TestRun;
    const Execution = load('test-runs/test-run-execution.entity').TestRunExecution;
    const Item = load('test-runs/test-run-item.entity').TestRunItem;
    const Service = load('test-runs/test-runs.service').TestRunsService;
    const run = await source.getRepository(Run).save({ name: 'Live projection run', projectId: project.id, executionMode: 'manual' });
    const execution = await source.getRepository(Execution).save({ testRunId: run.id, executionIndex: 1, trigger: 'manual', status: 'not_started' });
    const item = await source.getRepository(Item).save({ testRunId: run.id, testRunExecutionId: execution.id,
      testCaseId: testCase.id, tcRefId: 'CAT-1', snapshotTitle: 'Frozen title' });
    const service = Object.assign(Object.create(Service.prototype), {
      itemRepo: source.getRepository(Item), catalog, transactions: scopes, dataSource: source,
    });
    const other = source.createQueryRunner();
    await other.connect();
    const original = catalog.liveDefinitions.bind(catalog);
    const query = vi.spyOn(catalog, 'liveDefinitions').mockImplementationOnce(async (...args) => {
      await other.query('UPDATE test_cases SET title=$1 WHERE id=$2', ['Concurrent title', testCase.id]);
      return original(...args);
    });
    try {
      const resolved = await service.resolveExecutableItemByTcRefId(run.id, execution.id, 'CAT-1');
      expect(resolved.id).toBe(item.id);
      expect(resolved.testCase.title).toBe('Case');
      expect(resolved.snapshotTitle).toBe('Frozen title');
      expect(Object.getPrototypeOf(resolved.testCase)).toBe(Object.prototype);
      await expect(service.resolveExecutableItemByTcRefId(run.id, execution.id, 'CAT-999')).rejects.toThrow('was not selected');
    } finally {
      query.mockRestore();
      await other.query('UPDATE test_cases SET title=$1 WHERE id=$2', ['Case', testCase.id]);
      await other.release();
      await source.getRepository(Run).delete(run.id);
    }
  });

  it('copies execution definitions with exactly the existing ancestor depth and no entity objects', async () => {
    const [definition] = await catalog.snapshots([testCase.id]);
    expect(Object.getPrototypeOf(definition)).toBe(Object.prototype);
    expect(definition).toMatchObject({ id: testCase.id, refId: 'CAT-1', folderId: testCase.folderId, tags: [{ name: 'Smoke', color: '#123456' }] });
    expect(definition.folder?.parent?.parent?.background).toBe('Given inherited background');
    expect(definition.folder?.parent?.parent?.parent?.parent).toBeUndefined();
    expect(definition).not.toHaveProperty('project');
    expect(definition).not.toHaveProperty('metadata');
    expect(Object.getPrototypeOf(definition.folder!)).toBe(Object.prototype);
    const [plain] = await catalog.runnableDefinitions([testCase.id]);
    expect(plain.folder).toBeUndefined();
    expect(plain.tags).toBeUndefined();
    expect(await catalog.caseContents([testCase.id])).toEqual([{ id: testCase.id, content: testCase.content }]);
  });

  it('keeps scoped catalog reads in the original repeatable-read snapshot', async () => {
    const other = source.createQueryRunner();
    await other.connect();
    try {
      await source.transaction('REPEATABLE READ', async (manager) => {
        await manager.query('SELECT id FROM test_suite_workflows WHERE id = $1', [workflow.id]);
        const scope = scopes.current();
        await other.query('UPDATE test_suite_workflows SET name = $1 WHERE id = $2', ['Changed outside', workflow.id]);
        expect((await catalog.workflow(workflow.id, suite.id, scope))?.name).toBe('Pipeline');
        expect((await catalog.workflow(workflow.id, suite.id))?.name).toBe('Changed outside');
        expect(await catalog.projectDispatchConfiguration(project.id, scope)).toEqual({ id: project.id, githubRepoOwner: 'catalog-owner' });
      });
    } finally { await other.release(); }
  });

  it('sees coordinator writes before commit and leaves rollback under its control', async () => {
    await expect(source.transaction(async (manager) => {
      await manager.update(production.TestCase, testCase.id, { title: 'Uncommitted title' });
      expect((await catalog.snapshots([testCase.id], scopes.current()))[0].title).toBe('Uncommitted title');
      expect((await catalog.snapshots([testCase.id]))[0].title).toBe('Case');
      throw new Error('execution failed');
    })).rejects.toThrow('execution failed');
    expect((await catalog.snapshots([testCase.id]))[0].title).toBe('Case');
  });

  it('preserves workflow path normalization, trimming and default demotion', async () => {
    const creator = new production.CreateSuiteWorkflowUseCase(source.getRepository(production.TestSuite), source.getRepository(production.TestSuiteWorkflow));
    const first = await creator.execute({ projectId: project.id, suiteId: suite.id, dto: { name: ' First ', workflowFile: '/first.yml', isDefault: true } });
    const second = await creator.execute({ projectId: project.id, suiteId: suite.id, dto: { name: ' Second ', workflowFile: 'second.yml', githubRepoName: ' repo ', isDefault: true } });
    expect(first.workflowFile).toBe('.github/workflows/first.yml');
    expect(second).toMatchObject({ name: 'Second', githubRepoName: 'repo', isDefault: true });
    expect((await catalog.workflow(first.id))?.isDefault).toBe(false);
    const updater = new production.UpdateSuiteWorkflowUseCase(source.getRepository(production.TestSuite), source.getRepository(production.TestSuiteWorkflow));
    await updater.execute({ projectId: project.id, suiteId: suite.id, workflowId: first.id, dto: { isDefault: true } });
    expect((await catalog.workflow(second.id))?.isDefault).toBe(false);
    expect((await catalog.suiteWorkflows(suite.id))[0].id).toBe(first.id);
  });

  it('keeps default and nonempty suite deletion restrictions', async () => {
    const deletion = new production.DeleteTestSuiteUseCase(source.getRepository(production.TestSuite));
    await expect(deletion.execute({ projectId: project.id, id: suite.id })).rejects.toThrow('Cannot delete the default test suite');
    const nonDefault = await source.getRepository(production.TestSuite).save({ name: 'Nonempty', projectId: project.id });
    await source.getRepository(production.Folder).save({ name: 'Nonempty folder', projectId: project.id, testSuiteId: nonDefault.id });
    await expect(deletion.execute({ projectId: project.id, id: nonDefault.id })).rejects.toThrow('Cannot delete test suite that contains folders');
    expect(await catalog.suite({ id: nonDefault.id, projectId: project.id })).toMatchObject({ id: nonDefault.id });
  });
  const commandDoubles = () => ({ cache: { set: vi.fn(), del: vi.fn() }, audit: { log: vi.fn() } });
  const command = (slug: string, name: string) => load(`test-management/features/${slug}/${slug}.use-case`)[name];
  const createCase = (title: string, refId: string) => source.getRepository(production.TestCase).save({
    title, refId, content: `Scenario: ${title}\n  Given a case`, projectId: project.id, folderId: testCase.folderId, tags: [],
  });
  // A real transaction with a participant failure after an actual persisted write.
  // The proxy changes only the test's coordinator callback, never global persistence.
  const failingSource = (method: 'save' | 'update' | 'query', matches: (args: any[]) => boolean) => ({
    transaction: (work: (manager: any) => Promise<unknown>) => source.transaction(async (manager) => {
      const proxy = new Proxy(manager, { get(target, property) {
        const value = Reflect.get(target, property, target);
        if (property === method) return async (...args: any[]) => {
          const result = await value.apply(target, args);
          if (matches(args)) throw new Error('injected catalog write failure');
          return result;
        };
        return typeof value === 'function' ? value.bind(target) : value;
      } });
      return work(proxy);
    }),
  });

  it('rolls back real bulk-tag junction writes without publishing caches or audit', async () => {
    const first = await createCase('Bulk first', 'BULK-1');
    const second = await createCase('Bulk second', 'BULK-2');
    const tag = await source.getRepository(production.Tag).save({ name: 'Bulk tag', projectId: project.id, color: '#123456' });
    const { cache, audit } = commandDoubles();
    const Bulk = command('apply-bulk-test-case-tags', 'ApplyBulkTestCaseTagsUseCase');
    const failing = new Bulk(failingSource('save', () => true), cache, audit);
    const input = { projectId: project.id, dto: { testCaseIds: [first.id, second.id], tagIds: [tag.id], mode: 'replace' } };
    await expect(failing.execute(input)).rejects.toThrow('injected catalog write failure');
    for (const id of [first.id, second.id]) {
      expect((await source.getRepository(production.TestCase).findOneOrFail({ where: { id }, relations: ['tags'] })).tags).toEqual([]);
    }
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.del).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    await expect(new Bulk(source, cache, audit).execute(input)).resolves.toEqual({ updated: 2 });
    expect(audit.log).toHaveBeenCalledTimes(2);
    for (const id of [first.id, second.id]) {
      expect((await source.getRepository(production.TestCase).findOneOrFail({ where: { id }, relations: ['tags'] })).tags.map((item) => item.id)).toEqual([tag.id]);
    }
  });

  it('keeps reference clear/reassign writes and the project counter in one rollback boundary', async () => {
    const isolatedProject = await source.getRepository(production.Project).save({ name: 'Reference contract', slug: 'reference-contract', tcPrefix: 'SYNCX' });
    const cases = await source.getRepository(production.TestCase).save([
      { title: 'Reference one', refId: 'OLDX-1', projectId: isolatedProject.id },
      { title: 'Reference two', refId: 'OLDX-2', projectId: isolatedProject.id },
    ]);
    const { cache, audit } = commandDoubles();
    const Sync = command('sync-test-case-references', 'SyncTestCaseReferencesUseCase');
    const failed = new Sync(failingSource('update', () => true), cache, audit);
    await expect(failed.execute({ projectId: isolatedProject.id })).rejects.toThrow('injected catalog write failure');
    expect((await source.getRepository(production.TestCase).find({ where: { projectId: isolatedProject.id }, order: { id: 'ASC' } })).map((row) => row.refId)).toEqual(['OLDX-1', 'OLDX-2']);
    expect((await source.getRepository(production.Project).findOneByOrFail({ id: isolatedProject.id })).nextRefNumber).toBe(0);
    expect(cache.set).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    await expect(new Sync(source, cache, audit).execute({ projectId: isolatedProject.id })).resolves.toMatchObject({ updated: 2, conflicts: [] });
    expect((await source.getRepository(production.TestCase).find({ where: { projectId: isolatedProject.id }, order: { id: 'ASC' } })).map((row) => row.refId)).toEqual(['SYNCX-1', 'SYNCX-2']);
    expect((await source.getRepository(production.Project).findOneByOrFail({ id: isolatedProject.id })).nextRefNumber).toBe(2);
    expect(audit.log).toHaveBeenCalledTimes(cases.length);
  });

  it('rolls back a folder reorder after the actual update and keeps post-commit effects outside', async () => {
    const folder = await source.getRepository(production.Folder).save({ name: 'Reorder contract', projectId: project.id, testSuiteId: suite.id });
    const cases = await source.getRepository(production.TestCase).save([
      { title: 'Order one', refId: 'ORDER-1', projectId: project.id, folderId: folder.id, sequence: 1 },
      { title: 'Order two', refId: 'ORDER-2', projectId: project.id, folderId: folder.id, sequence: 2 },
    ]);
    const { cache, audit } = commandDoubles();
    const Reorder = command('reorder-folder-test-cases', 'ReorderFolderTestCasesUseCase');
    const input = { folderId: folder.id, orderedIds: [cases[1].id, cases[0].id] };
    await expect(new Reorder(source.getRepository(production.Folder), failingSource('query', ([sql]) => sql.includes('WITH ORDINALITY')), cache, audit).execute(input)).rejects.toThrow('injected catalog write failure');
    const order = async () => (await source.getRepository(production.TestCase).find({ where: { folderId: folder.id }, order: { sequence: 'ASC' } })).map((row) => row.id);
    expect(await order()).toEqual(cases.map((row) => row.id));
    expect(cache.set).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    await expect(new Reorder(source.getRepository(production.Folder), source, cache, audit).execute(input)).resolves.toEqual({ reordered: 2 });
    expect(await order()).toEqual(input.orderedIds);
    expect(audit.log).toHaveBeenCalledTimes(1);
  });

  const caseFacade = (dataSource: any = source) => {
    const { cache, audit } = commandDoubles();
    const enrichment = { scheduleEmbed: vi.fn(), warnDuplicate: vi.fn() };
    const Creation = load('test-management/domain/test-case-creation').TestCaseCreation;
    const creation = new Creation(source.getRepository(production.TestCase), source.getRepository(production.Tag), dataSource, cache, enrichment, audit);
    const Search = load('test-management/domain/test-case-search').TestCaseSearch;
    const Facade = load('test-management/public/catalog-cases.facade').CatalogCasesFacade;
    const Get = command('get-test-case', 'GetTestCaseUseCase');
    const Create = command('create-test-case', 'CreateTestCaseUseCase');
    const Embedded = command('create-embedded-scenario', 'CreateEmbeddedScenarioUseCase');
    const Root = command('create-root-test-case', 'CreateRootTestCaseUseCase');
    const Update = command('update-test-case', 'UpdateTestCaseUseCase');
    const Delete = command('delete-test-case', 'DeleteTestCaseUseCase');
    const facade = new Facade(new Search(source.getRepository(production.TestCase), source, cache, { getUserProjectIds: vi.fn() }),
      new Get(source.getRepository(production.TestCase)), new Create(source.getRepository(production.Folder), creation),
      new Embedded(creation), new Root(creation),
      new Update(source.getRepository(production.TestCase), source.getRepository(production.TestCaseMetadata), source.getRepository(production.Tag),
        source.getRepository(production.Folder), source, cache, enrichment, audit),
      new Delete(source.getRepository(production.TestCase), cache, audit), cache);
    return { facade, cache, audit, enrichment };
  };

  it('preserves Cucumber provenance, skip removal and local-project isolation through real catalog writes', async () => {
    const domain = (slug: string, name: string) => load(`test-management/domain/${slug}`)[name];
    const cache = { get: vi.fn().mockResolvedValue(undefined), set: vi.fn(), del: vi.fn() };
    const remote = { fetch: vi.fn().mockResolvedValue({ data: [] }) };
    const SourceCatalog = domain('cucumber-source-catalog', 'CucumberSourceCatalog');
    const Text = domain('cucumber-scenario-text', 'CucumberScenarioText');
    const State = domain('cucumber-migration-state', 'CucumberMigrationState');
    const Destination = domain('cucumber-destination', 'CucumberDestination');
    const skipRepo = source.getRepository(load('test-management/domain/cucumber-migration-skip.entity').CucumberMigrationSkip);
    const sourceCatalog = new SourceCatalog(cache, remote, new Text());
    const state = new State(skipRepo, source.getRepository(production.TestCaseMetadata), cache, sourceCatalog);
    const destination = new Destination(source.getRepository(production.Folder), source.getRepository(production.TestSuite));
    const Import = command('import-cucumber-scenarios', 'ImportCucumberScenariosUseCase');
    const CreateSkip = command('create-cucumber-migration-skip', 'CreateCucumberMigrationSkipUseCase');
    const RemoveSkip = command('remove-cucumber-migration-skip', 'RemoveCucumberMigrationSkipUseCase');
    const importer = new Import(caseFacade().facade, sourceCatalog, state, destination, {});
    const actor = { id: null, sub: 'fixture|cucumber' };
    const scenario = { id: 'provenance-1', name: 'Imported provenance', description: '', folderId: 'remote-folder',
      folderName: 'Remote folder', content: 'Scenario: imported\n  Given provenance', priority: 'high',
      tags: [{ key: 'coverage', value: 'auto' }] };
    const body = { cucumberProjectId: 'remote-project', testSuiteId: suite.id, importMode: 'selected-scenarios',
      scenarios: [scenario], scenarioFolderPaths: { [scenario.id]: ['Cucumber contract'] } };
    const input = { testsaurusProjectId: project.id, body, actor };
    expect(await importer.execute(input)).toMatchObject({ imported: 1, skipped: 0, foldersCreated: 1, failures: [] });
    const [provenance] = await state.getImportedScenarioRows(project.id, body.cucumberProjectId, [scenario.id]);
    const saved = await caseFacade().facade.findOne(Number(provenance.testCaseId));
    expect(saved).toMatchObject({ title: scenario.name, automationTestCoverage: 'auto', priority: 'high',
      metadata: expect.arrayContaining([expect.objectContaining({ key: 'cucumberStudioId', value: scenario.id }),
        expect.objectContaining({ key: 'cucumberStudioProjectId', value: body.cucumberProjectId })]) });
    expect(await importer.execute(input)).toMatchObject({ imported: 0, skipped: 1, failures: [] });

    const skipBody = { cucumberProjectId: body.cucumberProjectId, entityType: 'scenario', entityId: 'provenance-2', reason: '  Later  ' };
    const createSkip = new CreateSkip(skipRepo, state);
    await createSkip.execute({ testsaurusProjectId: project.id, body: skipBody, actor });
    const pendingInput = { ...input, body: { ...body, scenarios: [{ ...scenario, id: skipBody.entityId }] } };
    expect(await importer.execute(pendingInput)).toMatchObject({ imported: 0, skipped: 1, failures: [] });
    await new RemoveSkip(skipRepo, state).execute({ testsaurusProjectId: project.id, body: skipBody });
    expect(await importer.execute(pendingInput)).toMatchObject({ imported: 1, skipped: 0, failures: [] });

    const otherProject = await source.getRepository(production.Project).save({ name: 'Cucumber isolation', slug: 'cucumber-isolation' });
    const otherSuite = await source.getRepository(production.TestSuite).save({ name: 'Other suite', projectId: otherProject.id });
    expect(await importer.execute({ ...input, testsaurusProjectId: otherProject.id, body: { ...body, testSuiteId: otherSuite.id } }))
      .toMatchObject({ imported: 1, skipped: 0, failures: [] });
    const [otherProvenance] = await state.getImportedScenarioRows(otherProject.id, body.cucumberProjectId, [scenario.id]);
    expect(Number(otherProvenance.testCaseId)).not.toBe(Number(provenance.testCaseId));
    expect(await state.getImportedScenarioRows(project.id, 'another-remote-project', [scenario.id])).toEqual([]);
  });

  it('returns plain case/tag/metadata data through the public write and lookup contract', async () => {
    const { facade, enrichment, audit } = caseFacade();
    const tag = await source.getRepository(production.Tag).save({ name: 'Contract tag', projectId: project.id, color: '#654321' });
    const created = await facade.createInProjectRoot(project.id, { title: '  Public case  ', content: 'Scenario: public\n  Given a case',
      tagIds: [tag.id], metadata: [{ key: 'env', value: 'contract' }] });
    expect(created).toMatchObject({ title: 'Public case', isEmbedded: false, folderId: null, tags: [{ id: tag.id }], metadata: [{ key: 'env', value: 'contract' }] });
    expect(Object.getPrototypeOf(created)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(created.tags[0])).toBe(Object.prototype);
    expect(Object.getPrototypeOf(created.metadata[0])).toBe(Object.prototype);
    expect(created).not.toHaveProperty('project');
    expect(created.metadata[0]).not.toHaveProperty('testCase');
    expect(created.metadata[0]).not.toHaveProperty('testCaseId');
    expect(enrichment.scheduleEmbed).toHaveBeenCalledWith(created.id);
    expect(enrichment.warnDuplicate).toHaveBeenCalledWith(created.id, created.content, project.id);
    const updated = await facade.update(created.id, { automationTestCoverage: 'stale', metadata: [{ key: 'env', value: 'changed' }] }, { id: null, sub: 'contract' }, { reason: 'health contract' });
    expect(updated.automationTestCoverage).toBe('stale');
    expect(updated.metadata).toEqual([expect.objectContaining({ key: 'env', value: 'changed' })]);
    expect(enrichment.scheduleEmbed).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenLastCalledWith('TestCase', created.id, project.id, 'updated', { id: null, sub: 'contract' }, expect.objectContaining({ reason: 'health contract' }));
    expect(await facade.findOne(created.id)).toMatchObject({ title: 'Public case', automationTestCoverage: 'stale' });
  });

  it('serializes concurrent creations through the existing project reference/sequence lock', async () => {
    const isolated = await source.getRepository(production.Project).save({ name: 'Creation concurrency', slug: 'creation-concurrency', tcPrefix: 'CRX' });
    const { facade } = caseFacade();
    const results = await Promise.all([1, 2].map((index) => facade.createInProjectRoot(isolated.id,
      { title: `Concurrent ${index}`, content: `Scenario: concurrent ${index}\n  Given a case` })));
    expect(results.map((row: any) => row.refId).sort()).toEqual(['CRX-1', 'CRX-2']);
    expect(results.map((row: any) => row.sequence).sort()).toEqual([1, 2]);
    expect((await source.getRepository(production.Project).findOneByOrFail({ id: isolated.id })).nextRefNumber).toBe(2);
  });

  it('keeps failed creation writes from publishing any enrichment, cache or audit effects', async () => {
    const { facade, cache, audit, enrichment } = caseFacade(failingSource('save', () => true));
    const before = await source.getRepository(production.TestCase).count();
    await expect(facade.createInProjectRoot(project.id, { title: 'Failed public case', content: 'Scenario: failed\n  Given a case' })).rejects.toThrow('injected catalog write failure');
    expect(await source.getRepository(production.TestCase).count()).toBe(before);
    expect(cache.set).not.toHaveBeenCalled();
    expect(cache.del).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
    expect(enrichment.scheduleEmbed).not.toHaveBeenCalled();
    expect(enrichment.warnDuplicate).not.toHaveBeenCalled();
  });

  it('preserves the gated joined health population, audit grace period and qualifying execution policy', async () => {
    const old = new Date(Date.now() - 30 * 86400000);
    const recent = new Date(Date.now() - 86400000);
    const cohort = await source.getRepository(production.Project).save({ name: 'Health cohort', slug: 'health-cohort' });
    const other = await source.getRepository(production.Project).save({ name: 'No GitHub cohort', slug: 'no-github-cohort' });
    const rows = await source.getRepository(production.TestCase).save([
      { title: 'Health stale', refId: 'HEALTH-1', projectId: cohort.id, status: 'active', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health recently executed', refId: 'HEALTH-2', projectId: cohort.id, status: 'active', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health skipped execution', refId: 'HEALTH-3', projectId: cohort.id, status: 'active', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health recently auto', refId: 'HEALTH-4', projectId: cohort.id, status: 'active', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health newly created', refId: 'HEALTH-5', projectId: cohort.id, status: 'active', automationTestCoverage: 'auto', createdAt: recent },
      { title: 'Health low priority', refId: 'HEALTH-6', projectId: cohort.id, status: 'active', priority: 'low', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health manual', refId: 'HEALTH-7', projectId: cohort.id, status: 'active', automationTestCoverage: 'manual', createdAt: old },
      { title: 'Health draft', refId: 'HEALTH-8', projectId: cohort.id, status: 'draft', automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health embedded', refId: 'HEALTH-9', projectId: cohort.id, status: 'active', isEmbedded: true, automationTestCoverage: 'auto', createdAt: old },
      { title: 'Health no GitHub', refId: 'HEALTH-10', projectId: other.id, status: 'active', automationTestCoverage: 'auto', createdAt: old },
    ]);
    const Run = load('test-runs/test-run.entity').TestRun;
    const Execution = load('test-runs/test-run-execution.entity').TestRunExecution;
    const Item = load('test-runs/test-run-item.entity').TestRunItem;
    const Audit = load('identity/domain/audit-log.entity').AuditLog;
    const run = await source.getRepository(Run).save({ name: 'Health GitHub run', projectId: cohort.id, executionMode: 'automated' });
    const execution = await source.getRepository(Execution).save({ testRunId: run.id, executionIndex: 1, trigger: 'github', status: 'completed', finishedAt: recent });
    await source.getRepository(Item).save([
      { testRunId: run.id, testRunExecutionId: execution.id, testCaseId: rows[1].id, executionStatus: 'passed' },
      { testRunId: run.id, testRunExecutionId: execution.id, testCaseId: rows[2].id, executionStatus: 'skipped' },
    ]);
    await source.getRepository(Audit).save({ entityType: 'TestCase', entityId: rows[3].id, projectId: cohort.id,
      action: 'updated', diff: { changes: { automationTestCoverage: { old: 'manual', new: 'auto' } } }, createdAt: recent });
    const Evidence = load('test-management/adapters/automation-health-evidence.adapter').AutomationHealthEvidenceAdapter;
    const Health = command('run-automation-health-check', 'RunAutomationHealthCheckUseCase');
    const registry = new (load('test-management/public/automation-health-evidence.registry').AutomationHealthEvidenceRegistry)();
    const executionReader = new (load('test-execution/public/execution-automation-health.facade').ExecutionAutomationHealthFacade)(
      new (load('test-execution/features/list-github-automation-projects/list-github-automation-projects.use-case').ListGithubAutomationProjectsUseCase)(source, scopes),
      new (load('test-execution/features/get-latest-automation-activity/get-latest-automation-activity.use-case').GetLatestAutomationActivityUseCase)(source, scopes));
    const auditReader = new (load('identity/adapters/automation-health-audit.reader').AutomationHealthAuditReader)(source, scopes);
    registry.registerExecution(executionReader);
    registry.registerAudit(auditReader);
    const evidence = new Evidence(source, scopes, registry);
    expect(await evidence.countScannedCandidates()).toBe(6);
    const staleIds = [rows[0].id, rows[2].id, rows[5].id];
    expect(await evidence.findStaleTestCaseIds(14)).toEqual(staleIds);
    await source.transaction('REPEATABLE READ', async em => {
      const [legacyCount] = await em.query(COUNT_SCANNED_CANDIDATES_QUERY);
      const legacyIds = await em.query(STALE_TEST_CASES_QUERY, [14, ['passed', 'failed', 'error', 'other', 'completed']]);
      expect(await evidence.countScannedCandidates()).toBe(Number(legacyCount.count));
      expect(await evidence.findStaleTestCaseIds(14)).toEqual(legacyIds.map((row: { id: number }) => row.id));
    });
    // Keep PostgreSQL microseconds in owner evidence, including the strict boundary.
    await source.transaction('REPEATABLE READ', async em => {
      await em.query(`UPDATE test_cases SET "createdAt" = NOW() - INTERVAL '14 days' - INTERVAL '1 microsecond' WHERE id = $1`, [rows[0].id]);
      await em.query(`UPDATE test_cases SET "createdAt" = NOW() - INTERVAL '14 days' + INTERVAL '1 microsecond' WHERE id = $1`, [rows[5].id]);
      await em.query(`UPDATE test_run_executions SET "finishedAt" = NOW() - INTERVAL '14 days' - INTERVAL '1 microsecond' WHERE id = $1`, [execution.id]);
      await em.query(`UPDATE audit_logs SET "createdAt" = NOW() - INTERVAL '14 days' + INTERVAL '1 microsecond' WHERE "entityType" = 'TestCase' AND "entityId" = $1`, [rows[3].id]);
      const legacyIds = await em.query(STALE_TEST_CASES_QUERY, [14, ['passed', 'failed', 'error', 'other', 'completed']]);
      expect(await evidence.findStaleTestCaseIds(14)).toEqual(legacyIds.map((row: { id: number }) => row.id));
      expect(legacyIds.map((row: { id: number }) => row.id)).toContain(rows[0].id);
      expect(legacyIds.map((row: { id: number }) => row.id)).not.toContain(rows[5].id);
      expect(legacyIds.map((row: { id: number }) => row.id)).toContain(rows[1].id);
      expect(legacyIds.map((row: { id: number }) => row.id)).not.toContain(rows[3].id);
    });
    await source.getRepository(production.TestCase).update({ id: rows[0].id }, { createdAt: old });
    await source.getRepository(production.TestCase).update({ id: rows[5].id }, { createdAt: old });
    await source.getRepository(Execution).update({ id: execution.id }, { finishedAt: recent });
    await source.query(`UPDATE audit_logs SET "createdAt" = $1 WHERE "entityType" = 'TestCase' AND "entityId" = $2`, [recent, rows[3].id]);
    // A concurrent committed catalog edit between evidence reads cannot tear the snapshot.
    const writer = source.createQueryRunner();
    await writer.connect();
    try {
      const concurrentRegistry = new (load('test-management/public/automation-health-evidence.registry').AutomationHealthEvidenceRegistry)();
      concurrentRegistry.registerExecution(executionReader);
      concurrentRegistry.registerAudit({ latestBecameAutoTimes: async (scope: unknown) => {
        await writer.query(`UPDATE test_cases SET "createdAt" = NOW() WHERE id = $1`, [rows[0].id]);
        return auditReader.latestBecameAutoTimes(scope);
      } });
      const concurrentEvidence = new Evidence(source, scopes, concurrentRegistry);
      await source.transaction('REPEATABLE READ', async em => {
        const before = await em.query(STALE_TEST_CASES_QUERY, [14, ['passed', 'failed', 'error', 'other', 'completed']]);
        expect(await concurrentEvidence.findStaleTestCaseIds(14)).toEqual(before.map((row: { id: number }) => row.id));
      });
    } finally { await writer.release(); }
    await source.getRepository(production.TestCase).update({ id: rows[0].id }, { createdAt: old });
    const { facade, audit, enrichment } = caseFacade();
    const operation = new Health(evidence, facade);
    await expect(operation.execute({ inactivityDays: 14 })).resolves.toEqual({ scanned: 6, stale: 3, flipped: 3, healthy: 3, unchanged: 0, errors: 0 });
    for (const id of staleIds) expect((await facade.findOne(id)).automationTestCoverage).toBe('stale');
    expect(enrichment.scheduleEmbed).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledTimes(3);
    expect(audit.log).toHaveBeenCalledWith('TestCase', staleIds[0], cohort.id, 'updated', expect.anything(), expect.objectContaining({ action: 'scheduled_health_check', inactivityDays: 14 }));
    expect(await evidence.findStaleTestCaseIds(14)).toEqual([]);
  });

});
