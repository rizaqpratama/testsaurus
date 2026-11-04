import { createRequire } from 'node:module';
import path from 'node:path';
import { DataSource } from 'typeorm';
import type { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../src/database/database.config';
import type { Folder } from '../src/folders/folder.entity';
import type { TypeOrmTransactionScopes } from '../src/platform/database/typeorm-transaction-scopes';
import type { Project } from '../src/projects/project.entity';
import type { Tag } from '../src/tags/tag.entity';
import type { TestCase } from '../src/test-cases/test-case.entity';
import type { CreateSuiteWorkflowUseCase } from '../src/test-management/features/create-suite-workflow/create-suite-workflow.use-case';
import type { DeleteTestSuiteUseCase } from '../src/test-management/features/delete-test-suite/delete-test-suite.use-case';
import type { GetExecutionCaseContentsUseCase } from '../src/test-management/features/get-execution-case-contents/get-execution-case-contents.use-case';
import type { GetExecutionDefinitionsUseCase } from '../src/test-management/features/get-execution-definitions/get-execution-definitions.use-case';
import type { GetProjectDispatchConfigurationUseCase } from '../src/test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case';
import type { GetProjectLabelUseCase } from '../src/test-management/features/get-project-label/get-project-label.use-case';
import type { GetSuiteDispatchWorkflowsUseCase } from '../src/test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case';
import type { ListEmbeddedDefinitionsUseCase } from '../src/test-management/features/list-embedded-definitions/list-embedded-definitions.use-case';
import type { ListExecutionPlanTagsUseCase } from '../src/test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case';
import type { ResolveSuiteWorkflowUseCase } from '../src/test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case';
import type { ResolveTestSuiteUseCase } from '../src/test-management/features/resolve-test-suite/resolve-test-suite.use-case';
import type { UpdateSuiteWorkflowUseCase } from '../src/test-management/features/update-suite-workflow/update-suite-workflow.use-case';
import type { ExecutionCatalogFacade } from '../src/test-management/public/execution-catalog.facade';
import type { TestSuiteWorkflow } from '../src/test-suites/test-suite-workflow.entity';
import type { TestSuite } from '../src/test-suites/test-suite.entity';

// Only the disposable migration harness supplies this URL (a separate empty database).
const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Catalog public contracts (PostgreSQL)', () => {
  const load = (module: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', module));
  let production: {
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
      GetProjectLabelUseCase: load('test-management/features/get-project-label/get-project-label.use-case').GetProjectLabelUseCase,
      GetExecutionDefinitionsUseCase: load('test-management/features/get-execution-definitions/get-execution-definitions.use-case').GetExecutionDefinitionsUseCase,
      GetExecutionCaseContentsUseCase: load('test-management/features/get-execution-case-contents/get-execution-case-contents.use-case').GetExecutionCaseContentsUseCase,
      ListEmbeddedDefinitionsUseCase: load('test-management/features/list-embedded-definitions/list-embedded-definitions.use-case').ListEmbeddedDefinitionsUseCase,
      ResolveTestSuiteUseCase: load('test-management/features/resolve-test-suite/resolve-test-suite.use-case').ResolveTestSuiteUseCase,
      ResolveSuiteWorkflowUseCase: load('test-management/features/resolve-suite-workflow/resolve-suite-workflow.use-case').ResolveSuiteWorkflowUseCase,
      GetSuiteDispatchWorkflowsUseCase: load('test-management/features/get-suite-dispatch-workflows/get-suite-dispatch-workflows.use-case').GetSuiteDispatchWorkflowsUseCase,
      GetProjectDispatchConfigurationUseCase: load('test-management/features/get-project-dispatch-configuration/get-project-dispatch-configuration.use-case').GetProjectDispatchConfigurationUseCase,
      ListExecutionPlanTagsUseCase: load('test-management/features/list-execution-plan-tags/list-execution-plan-tags.use-case').ListExecutionPlanTagsUseCase,
      DATABASE_ENTITIES: load('database/database.config').DATABASE_ENTITIES,
      DATABASE_MIGRATIONS: load('database/database.config').DATABASE_MIGRATIONS,
      TypeOrmTransactionScopes: load('platform/database/typeorm-transaction-scopes').TypeOrmTransactionScopes,
      ExecutionCatalogFacade: load('test-management/public/execution-catalog.facade').ExecutionCatalogFacade,
      Project: load('projects/project.entity').Project,
      Folder: load('folders/folder.entity').Folder,
      Tag: load('tags/tag.entity').Tag,
      TestCase: load('test-cases/test-case.entity').TestCase,
      TestSuite: load('test-suites/test-suite.entity').TestSuite,
      TestSuiteWorkflow: load('test-suites/test-suite-workflow.entity').TestSuiteWorkflow,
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
      new production.ListExecutionPlanTagsUseCase(source, scopes)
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
});
