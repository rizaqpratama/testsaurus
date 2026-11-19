import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DataSource } from 'typeorm';

const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Catalog backup participation (PostgreSQL)', () => {
  const load = (name: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', name));
  let source: DataSource;
  let scopes: any;
  let catalog: any;
  let identity: any;
  let service: any;
  let storage: any;
  let knowledge: any;
  let embedding: any;
  let models: Record<string, any>;
  let project: any;
  let user: any;
  let role: any;
  let testCase: any;
  let member: any;
  let run: any;
  let archive: Buffer;
  let objects: Map<string, Buffer>;
  const oldFileKey = 'knowledge/backup-source.md';

  const op = (context: string, slug: string, name: string) => new (load(`${context}/features/${slug}/${slug}.use-case`)[name])(source, scopes);

  beforeAll(async () => {
    const config = load('platform/database/database.config');
    source = new DataSource({
      type: 'postgres', url, entities: config.DATABASE_ENTITIES,
      migrations: config.DATABASE_MIGRATIONS, migrationsRun: true
    });
    await source.initialize();
    scopes = new (load('platform/database/typeorm-transaction-scopes').TypeOrmTransactionScopes)(source);
    scopes.onModuleInit();
    catalog = new (load('test-management/public/catalog-backup.facade').CatalogBackupFacade)(
      op('test-management', 'get-backup-project', 'GetBackupProjectUseCase'),
      op('test-management', 'export-backup-catalog', 'ExportBackupCatalogUseCase'),
      op('test-management', 'apply-backup-project-settings', 'ApplyBackupProjectSettingsUseCase'),
      op('test-management', 'clear-backup-catalog', 'ClearBackupCatalogUseCase'),
      op('test-management', 'prepare-backup-catalog-restore', 'PrepareBackupCatalogRestoreUseCase'),
      op('test-management', 'restore-backup-cases', 'RestoreBackupCasesUseCase'),
      op('test-management', 'resolve-backup-workflow', 'ResolveBackupWorkflowUseCase'),
    );
    identity = new (load('identity/public/identity-directory.facade').IdentityDirectoryFacade)(
      op('identity', 'list-directory-users', 'ListDirectoryUsersUseCase'),
      op('identity', 'list-identity-role-names', 'ListIdentityRoleNamesUseCase'),
      op('identity', 'export-project-members', 'ExportProjectMembersUseCase'),
      op('identity', 'clear-project-members', 'ClearProjectMembersUseCase'),
      op('identity', 'restore-project-members', 'RestoreProjectMembersUseCase'),
    );
    models = Object.fromEntries(Object.entries({
      Project: 'test-management/domain/project.entity', Suite: 'test-management/domain/test-suite.entity',
      Folder: 'test-management/domain/folder.entity', Tag: 'test-management/domain/tag.entity',
      Case: 'test-management/domain/test-case.entity', Member: 'identity/domain/project-member.entity',
      User: 'identity/domain/user.entity', Role: 'identity/domain/role.entity',
      AuditLog: 'identity/domain/audit-log.entity',
      Run: 'test-execution/domain/test-run.entity', Execution: 'test-execution/domain/test-run-execution.entity', Item: 'test-execution/domain/test-run-item.entity',
      Knowledge: 'intelligence/domain/knowledge-document.entity',
    }).map(([name, file]) => [name, Object.values(load(file)).find(value => typeof value === 'function')]));
  });
  afterAll(async () => { scopes?.onModuleDestroy(); await source?.destroy(); });

  beforeEach(async () => {
    const key = randomUUID();
    project = await source.getRepository(models.Project).save({ name: `Backup ${key}`, slug: key, tcPrefix: `B${key.slice(0, 4)}`, nextRefNumber: 1 });
    const suite = await source.getRepository(models.Suite).save({ projectId: project.id, name: 'Default suite', isDefault: true });
    const parent = await source.getRepository(models.Folder).save({ projectId: project.id, testSuiteId: suite.id, name: 'Parent', position: 0 });
    const child = await source.getRepository(models.Folder).save({ projectId: project.id, testSuiteId: suite.id, name: 'Child', parentId: parent.id, position: 1 });
    const tag = await source.getRepository(models.Tag).save({ projectId: project.id, name: 'Smoke', color: '#123456' });
    testCase = await source.getRepository(models.Case).save({
      projectId: project.id, folderId: child.id,
      title: 'Archived case', content: 'Scenario: archived\n  Given a case', refId: `${project.tcPrefix}-1`,
      status: 'active', priority: 'high', sequence: 3, tags: [tag]
    });
    await source.query('INSERT INTO test_case_metadata ("testCaseId", key, value) VALUES ($1,$2,$3)', [testCase.id, 'area', 'checkout']);
    user = await source.getRepository(models.User).save({ auth0Sub: key, email: `${key}@example.test`, name: 'Backup member' });
    role = await source.getRepository(models.Role).save({ name: `Backup role ${key}` });
    member = await source.getRepository(models.Member).save({ projectId: project.id, userId: user.id, roles: [role] });
    run = await source.getRepository(models.Run).save({ projectId: project.id, name: 'Archived run', executionMode: 'manual' });
    const runExecution = await source.getRepository(models.Execution).save({ testRunId: run.id, executionIndex: 1, trigger: 'manual', status: 'not_started' });
    await source.getRepository(models.Run).update(run.id, { currentExecutionId: runExecution.id });
    await source.getRepository(models.Item).save({
      testRunId: run.id, testRunExecutionId: runExecution.id, testCaseId: testCase.id,
      tcRefId: testCase.refId, snapshotTitle: 'Frozen title', snapshotFolderId: child.id
    });
    await source.getRepository(models.Knowledge).save({ projectId: project.id, name: 'Guide', sourceType: 'file', sourceUrl: 'guide.md', storedFileKey: oldFileKey });
    objects = new Map([[oldFileKey, Buffer.from('# backup facts')]]);
    storage = {
      getObjectBuffer: vi.fn(async (key: string) => ({ buffer: objects.get(key), contentType: 'text/markdown' })),
      upload: vi.fn(async (buffer: Buffer, key: string) => { objects.set(key, buffer); }),
      delete: vi.fn(async (key: string) => { objects.delete(key); }),
    };
    knowledge = { getContent: vi.fn().mockResolvedValue({ content: 'backup facts' }), restoreContent: vi.fn().mockResolvedValue(undefined) };
    embedding = { reembedProject: vi.fn().mockResolvedValue({ total: 0, succeeded: 0, failed: 0 }) };
    const repo = (file: string, name: string) => source.getRepository(load(file)[name]);
    const auditLedger = {
      writeTransactional: (scope: any, entry: any) => scopes.within(scope, async () => { await source.getRepository(models.AuditLog).save(entry); }),
      insertRestored: (scope: any, entry: any) => scopes.within(scope, async () => { await source.getRepository(models.AuditLog).insert(entry); }),
      clearProject: (scope: any, projectId: number) => scopes.within(scope, async () => { await source.getRepository(models.AuditLog).delete({ projectId }); }),
      exportProject: (scope: any, projectId: number) => scopes.within(scope, () => source.getRepository(models.AuditLog).find({ where: { projectId }, order: { createdAt: 'ASC' } })),
    };
    const dashboards = new (load('test-execution/public/execution-dashboard-backup.facade').ExecutionDashboardBackupFacade)(
      source, scopes, { starterWidgets: () => [] }, auditLedger,
    );
    const executionCatalog = { workflowDefinitions: (ids: number[], scope: any) => op('test-management', 'get-catalog-workflows', 'GetCatalogWorkflowsUseCase').execute({ ids, scope }) };
    const ExecutionParticipant = load('test-execution/public/execution-project-backup.facade').ExecutionProjectBackupFacade;
    const execution = Object.assign(Object.create(ExecutionParticipant.prototype), {
      logger: { warn: vi.fn() }, runs: source.getRepository(models.Run), dataSource: source, transactions: scopes,
      catalog, executionCatalog, dashboards, storage,
    });
    const IntelligenceParticipant = load('intelligence/public/intelligence-project-backup.facade').IntelligenceProjectBackupFacade;
    const intelligence = Object.assign(Object.create(IntelligenceParticipant.prototype), {
      logger: { warn: vi.fn() }, profiles: repo('intelligence/domain/generation-profile.entity', 'GenerationProfile'),
      documents: source.getRepository(models.Knowledge), sessions: repo('intelligence/domain/ai-chat-session.entity', 'AiChatSession'),
      feedback: repo('intelligence/domain/ai-chat-feedback.entity', 'AiChatFeedback'), transactions: scopes,
      dataSource: source, storage, knowledge, embeddings: embedding,
    });
    const Participants = load('test-management/public/project-backup-participants').ProjectBackupParticipants;
    const participants = new Participants();
    participants.registerExecution(execution);
    participants.registerIntelligence(intelligence);
    const backupArchive = new (load('test-management/domain/backup/project-backup-archive').ProjectBackupArchive)(
      auditLedger, catalog, identity, scopes, source, participants,
    );
    service = new (load('test-management/features/restore-project-backup/restore-project-backup.use-case').RestoreProjectBackupUseCase)(
      catalog, scopes, backupArchive,
      new (load('test-management/domain/backup/project-backup-validation').ProjectBackupValidation)(catalog, identity, scopes),
      new (load('test-management/domain/backup/project-backup-restore').ProjectBackupRestoreCoordinator)(
        auditLedger, catalog, identity, scopes, source, storage, participants,
      ),
    );
    archive = (await backupArchive.buildZip(project.id)).buffer;
    await source.getRepository(models.Project).update(project.id, { name: `Changed ${key}` });
    await source.getRepository(models.Case).update(testCase.id, { title: 'Changed case' });
  });
  afterEach(async () => {
    await source.getRepository(models.Project).delete(project.id);
    await source.getRepository(models.User).delete(user.id);
    await source.getRepository(models.Role).delete(role.id);
  });

  it('round-trips the real archive with catalog/member/run ID remapping and post-commit work', async () => {
    const result = await service.execute({ projectId: project.id, archive, actorUserId: user.id });
    expect(result.projectId).toBe(project.id);
    expect(result.warnings).toEqual([]);
    expect((await source.getRepository(models.Project).findOneBy({ id: project.id })).name).toBe(project.name);
    const data = await catalog.exportCatalog(project.id);
    expect(data.folders).toHaveLength(2);
    const parent = data.folders.find((row: any) => row.name === 'Parent');
    const child = data.folders.find((row: any) => row.name === 'Child');
    expect(child.parentId).toBe(parent.id);
    expect(data.testCases[0]).toMatchObject({
      title: 'Archived case', refId: testCase.refId, folderId: child.id,
      sequence: 3, metadata: [{ key: 'area', value: 'checkout' }], tagIds: [data.tags[0].id]
    });
    expect(data.testCases[0].id).not.toBe(testCase.id);
    const restoredRuns = await source.getRepository(models.Run).find({ where: { projectId: project.id } });
    const [item] = await source.getRepository(models.Item).find({ where: { testRunId: restoredRuns[0].id } });
    expect(item).toMatchObject({ testCaseId: data.testCases[0].id, snapshotFolderId: child.id, snapshotTitle: 'Frozen title' });
    expect((await identity.exportMembers(project.id))[0]).toMatchObject({ userEmail: user.email, roleNames: [role.name] });
    expect(knowledge.restoreContent).toHaveBeenCalledWith(expect.any(Number), 'backup facts');
    expect(embedding.reembedProject).toHaveBeenCalledWith(project.id);
    const [doc] = await source.getRepository(models.Knowledge).find({ where: { projectId: project.id } });
    expect(objects.get(doc.storedFileKey)).toEqual(Buffer.from('# backup facts'));
  });

  it('rolls every participant back after a late failure and compensates only new storage uploads', async () => {
    const original = identity.restoreMembers.bind(identity);
    const failure = vi.spyOn(identity, 'restoreMembers').mockImplementationOnce(async (...args) => {
      await original(...args); throw new Error('late participant failure');
    });
    try { await expect(service.execute({ projectId: project.id, archive, actorUserId: user.id })).rejects.toThrow('late participant failure'); }
    finally { failure.mockRestore(); }
    expect((await source.getRepository(models.Project).findOneBy({ id: project.id })).name).toMatch(/^Changed /);
    expect((await source.getRepository(models.Case).findOneBy({ id: testCase.id })).title).toBe('Changed case');
    expect((await source.getRepository(models.Run).findOneBy({ id: run.id })).name).toBe('Archived run');
    expect((await identity.exportMembers(project.id))[0].id).toBe(member.id);
    expect(storage.upload).toHaveBeenCalledTimes(1);
    expect(storage.delete).toHaveBeenCalledWith(storage.upload.mock.calls[0][1]);
    expect(objects.size).toBe(1);
    expect(objects.has(oldFileKey)).toBe(true);
    expect(knowledge.restoreContent).not.toHaveBeenCalled();
    expect(embedding.reembedProject).not.toHaveBeenCalled();
  });

  it('rejects unscoped writes and preserves file/name workflow resolution in the target default suite', async () => {
    await expect(catalog.clearCatalog(project.id, undefined)).rejects.toThrow('active scope');
    const Workflow = load('test-management/domain/test-suite-workflow.entity').TestSuiteWorkflow;
    await source.transaction(async () => {
      const prepared = await catalog.prepareRestore(project.id, [], [], scopes.current());
      const workflow = await source.getRepository(Workflow).save({ suiteId: prepared.testSuiteId, name: 'Configured workflow', workflowFile: 'workflow.yml', isDefault: true });
      expect((await catalog.workflowForRestore(prepared.testSuiteId, 'workflow.yml', undefined, scopes.current())).id).toBe(workflow.id);
      expect((await catalog.workflowForRestore(prepared.testSuiteId, undefined, 'Configured workflow', scopes.current())).id).toBe(workflow.id);
      expect(await catalog.workflowForRestore(prepared.testSuiteId, undefined, undefined, scopes.current())).toBeNull();
    });
  });
});
