import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { DataSource } from 'typeorm';

const url = process.env.MIGRATION_CATALOG_DATABASE_URL;
describe.skipIf(!url)('Identity directory consumers (PostgreSQL)', () => {
  const load = (name: string) => createRequire(path.resolve('package.json'))(path.resolve('dist/src', name));
  let source: DataSource;
  let observer: DataSource;
  let scopes: any;
  let directory: any;
  let audit: any;
  let actors: any;
  let cache: Map<string, any>;
  let projectId: number;
  let userId: number;
  let roleName: string;
  let email: string;

  beforeAll(async () => {
    const config = load('platform/database/database.config');
    source = new DataSource({ type: 'postgres', url, entities: config.DATABASE_ENTITIES,
      migrations: config.DATABASE_MIGRATIONS, migrationsRun: true });
    await source.initialize();
    observer = new DataSource({ type: 'postgres', url });
    await observer.initialize();
    scopes = new (load('platform/database/typeorm-transaction-scopes').TypeOrmTransactionScopes)(source);
    scopes.onModuleInit();
    const operation = (slug: string, name: string) => new (load(`identity/features/${slug}/${slug}.use-case`)[name])(source, scopes);
    directory = new (load('identity/public/identity-directory.facade').IdentityDirectoryFacade)(
      operation('list-directory-users', 'ListDirectoryUsersUseCase'),
      operation('list-identity-role-names', 'ListIdentityRoleNamesUseCase'),
      operation('export-project-members', 'ExportProjectMembersUseCase'),
      operation('clear-project-members', 'ClearProjectMembersUseCase'),
      operation('restore-project-members', 'RestoreProjectMembersUseCase'),
    );
    actors = new (load('identity/public/identity-audit-actors.facade').IdentityAuditActorsFacade)(
      operation('get-audit-actors', 'GetAuditActorsUseCase'),
    );
    cache = new Map();
    audit = new (load('identity/domain/audit-log.service').AuditLogService)(
      source.getRepository(load('identity/domain/audit-log.entity').AuditLog),
      { get: async (key: string) => cache.get(key), set: async (key: string, value: any) => { cache.set(key, value); }, del: async (key: string) => { cache.delete(key); } },
      actors, source, scopes,
    );
  });
  afterAll(async () => {
    scopes?.onModuleDestroy();
    await observer?.destroy();
    await source?.destroy();
  });
  beforeEach(async () => {
    cache.clear();
    const key = randomUUID();
    email = `${key}@example.test`;
    roleName = `directory-${key}`;
    [ { id: projectId } ] = await source.query('INSERT INTO projects (name, slug) VALUES ($1,$1) RETURNING id', [key]);
    [ { id: userId } ] = await source.query('INSERT INTO users ("auth0Sub",email,name,"jiraToken","githubToken") VALUES ($1,$2,$3,$4,$4) RETURNING id', [key,email,'Original actor','must-not-leak']);
    await source.query('INSERT INTO roles (name) VALUES ($1)', [roleName]);
  });
  afterEach(async () => {
    await source.query('DELETE FROM audit_logs WHERE "projectId"=$1', [projectId]);
    await source.transaction(async () => { await directory.clearMembers(projectId, scopes.current()); });
    await source.query('DELETE FROM projects WHERE id=$1', [projectId]);
    await source.query('DELETE FROM users WHERE id=$1', [userId]);
    await source.query('DELETE FROM roles WHERE name=$1', [roleName]);
  });

  it('returns plain public user projections with no credential values', async () => {
    const [user] = await directory.usersByIds([userId]);
    expect(Object.getPrototypeOf(user)).toBe(Object.prototype);
    expect(user).toMatchObject({ id: userId, email, name: 'Original actor' });
    expect(JSON.stringify(user)).not.toMatch(/must-not-leak|jiraToken|githubToken/);
    expect(await directory.usersByIds([])).toEqual([]);
  });

  it('restores known members/roles, skips unmatched references and exports the original bundle shape', async () => {
    await source.transaction(async () => {
      const users = await directory.restoreMembers(projectId, [
        { userEmail: email, roleNames: [roleName, 'missing-role'] },
        { userEmail: 'missing@example.test', roleNames: [roleName] },
      ], [email, 'missing@example.test'], scopes.current());
      expect(users).toEqual([{ id: userId, email }]);
    });
    const members = await directory.exportMembers(projectId);
    expect(members).toEqual([{ id: expect.any(Number), userId, userEmail: email,
      userName: 'Original actor', roleNames: [roleName] }]);
  });

  it('rolls catalog writes and membership deletion/restoration back in the same transaction', async () => {
    await source.transaction(async () => directory.restoreMembers(projectId,
      [{ userEmail: email, roleNames: [roleName] }], [email], scopes.current()));
    const original = await directory.exportMembers(projectId);
    const [{ name }] = await source.query('SELECT name FROM projects WHERE id=$1', [projectId]);
    await expect(source.transaction(async em => {
      await em.query('UPDATE projects SET name=$2 WHERE id=$1', [projectId, 'will-rollback']);
      await directory.clearMembers(projectId, scopes.current());
      await directory.restoreMembers(projectId, [{ userEmail: email }], [email], scopes.current());
      throw new Error('later restore participant failed');
    })).rejects.toThrow('later restore participant failed');
    expect(await directory.exportMembers(projectId)).toEqual(original);
    expect(await source.query('SELECT name FROM projects WHERE id=$1', [projectId])).toEqual([{ name }]);
    await expect(directory.clearMembers(projectId, undefined)).rejects.toThrow('active scope');
  });

  it('reads audit rows and actor projections from one snapshot during a concurrent actor edit', async () => {
    await audit.log('TestCase', 123, projectId, 'created', { id: userId, sub: 'fallback' }, {});
    const User = load('identity/domain/user.entity').User;
    const expectedActor = await source.getRepository(User).findOne({ where: { id: userId } });
    const original = actors.actorsByIds.bind(actors);
    const lookup = vi.spyOn(actors, 'actorsByIds').mockImplementationOnce(async (ids: number[], scope: any) => {
      await observer.query('UPDATE users SET name=$2 WHERE id=$1', [userId, 'Concurrent actor']);
      return original(ids, scope);
    });
    const page = await audit.findByProject(projectId);
    expect(JSON.parse(JSON.stringify(page.data[0].actor))).toEqual(JSON.parse(JSON.stringify(expectedActor)));
    expect(page.data[0].actor.name).toBe('Original actor');
    expect(page.meta).toEqual({ page: 1, limit: 50, total: 1, pages: 1 });
    expect(JSON.stringify(page)).not.toContain('must-not-leak');
    lookup.mockRestore();
    cache.clear();
    expect((await audit.findByProject(projectId)).data[0].actor.name).toBe('Concurrent actor');
  });

  it('preserves cached summaries, actor deletion fallbacks and best-effort writes', async () => {
    await audit.log('TestCase', 123, projectId, 'created', { id: userId, sub: 'fallback' }, {});
    const summary = await audit.getEntityActors('TestCase', 123);
    expect(summary.createdBy).toMatchObject({ name: 'Original actor', email });
    await observer.query('DELETE FROM users WHERE id=$1', [userId]);
    expect(await audit.getEntityActors('TestCase', 123)).toEqual(summary);
    cache.clear();
    expect((await audit.getEntityActors('TestCase', 123)).createdBy).toMatchObject({ name: 'fallback', email: null });
    expect((await audit.findByProject(projectId)).data[0].actor).toBeNull();
    await expect(audit.log('TestCase', 123, projectId, 'updated', { id: userId, sub: null }, {})).resolves.toBeUndefined();
  });
});
