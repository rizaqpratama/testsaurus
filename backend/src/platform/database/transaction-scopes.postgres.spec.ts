import { randomUUID } from 'node:crypto';
import { DataSource, EntitySchema } from 'typeorm';
import { DatabaseTransactionScope } from '../public/database-transaction-scopes';
import { TypeOrmTransactionScopes } from './typeorm-transaction-scopes';

const url = process.env.MIGRATION_TEST_DATABASE_URL;
describe.skipIf(!url)('Opaque transaction participation (PostgreSQL)', () => {
  const schema = `scopes_${randomUUID().replaceAll('-', '')}`;
  let source: DataSource;
  let scopes: TypeOrmTransactionScopes;
  const ownerA = new EntitySchema({ name: 'ScopeOwnerA', tableName: 'owner_a', columns: { id: { type: Number, primary: true }, value: { type: String } } });
  const ownerB = new EntitySchema({ name: 'ScopeOwnerB', tableName: 'owner_b', columns: { id: { type: Number, primary: true }, value: { type: String } } });
  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url, entities: [ownerA, ownerB], extra: { options: `-c search_path=${schema}` } });
    await source.initialize();
    await source.query(`CREATE SCHEMA "${schema}"`);
    await source.query('CREATE TABLE owner_a (id integer PRIMARY KEY, value text NOT NULL)');
    await source.query('CREATE TABLE owner_b (id integer PRIMARY KEY, value text NOT NULL)');
    scopes = new TypeOrmTransactionScopes(source);
    scopes.onModuleInit();
  });
  afterAll(async () => {
    scopes?.onModuleDestroy();
    if (source?.isInitialized) { await source.query(`DROP SCHEMA "${schema}" CASCADE`); await source.destroy(); }
  });
  beforeEach(async () => { await source.query('TRUNCATE owner_a, owner_b'); });

  it('keeps participant repository writes in the original rollback boundary', async () => {
    const repository = source.getRepository(ownerB);
    await expect(source.transaction(async (manager) => {
      await manager.getRepository(ownerA).save({ id: 1, value: 'coordinator' });
      await scopes.within(scopes.current(), () => repository.save({ id: 1, value: 'participant' }));
      throw new Error('participant failure');
    })).rejects.toThrow('participant failure');
    expect(await source.getRepository(ownerA).count()).toBe(0);
    expect(await repository.count()).toBe(0);
  });

  it('reuses the same connection and preserves repeatable-read visibility', async () => {
    await source.getRepository(ownerA).save({ id: 1, value: 'before' });
    const other = source.createQueryRunner();
    await other.connect();
    try {
      await source.transaction('REPEATABLE READ', async (manager) => {
        const scope = scopes.current();
        const [root] = await manager.query('SELECT pg_backend_pid() AS pid');
        const [participant] = await scopes.within(scope, () => source.query('SELECT pg_backend_pid() AS pid'));
        expect(participant.pid).toBe(root.pid);
        const first = await scopes.within(scope, () => source.getRepository(ownerA).findOneByOrFail({ id: 1 }));
        await other.query("UPDATE owner_a SET value = 'after' WHERE id = 1");
        const second = await scopes.within(scope, () => source.getRepository(ownerA).findOneByOrFail({ id: 1 }));
        expect(first.value).toBe('before');
        expect(second.value).toBe('before');
      });
      expect((await source.getRepository(ownerA).findOneByOrFail({ id: 1 })).value).toBe('after');
    } finally { await other.release(); }
  });

  it('retains participant locks until the original transaction completes', async () => {
    await source.getRepository(ownerA).save({ id: 1, value: 'locked' });
    const other = source.createQueryRunner();
    await other.connect();
    try {
      await source.transaction(async () => {
        await scopes.within(scopes.current(), () => source.getRepository(ownerA).findOne({ where: { id: 1 }, lock: { mode: 'pessimistic_write' } }));
        await expect(other.query('SELECT id FROM owner_a WHERE id = 1 FOR UPDATE NOWAIT')).rejects.toMatchObject({ code: '55P03' });
      });
      await expect(other.query('SELECT id FROM owner_a WHERE id = 1 FOR UPDATE NOWAIT')).resolves.toHaveLength(1);
    } finally { await other.release(); }
  });

  it('rejects expired/forged scopes and independent participant transactions', async () => {
    let captured: DatabaseTransactionScope | undefined;
    await source.transaction(async () => {
      captured = scopes.current();
      await expect(scopes.within(captured, () => source.transaction(async () => 1))).rejects.toThrow('must reuse its scope');
    });
    await expect(scopes.within(captured, async () => 1)).rejects.toThrow('not active');
    await expect(scopes.within({} as DatabaseTransactionScope, async () => 1)).rejects.toThrow('not active');
    expect(scopes.current()).toBeUndefined();
  });

  it('isolates concurrent transaction scopes and keeps unscoped calls independent', async () => {
    let arrivals = 0;
    let release: () => void;
    const barrier = new Promise<void>((resolve) => { release = resolve; });
    const pids = await Promise.all([1, 2].map(() => source.transaction(async (manager) => {
      const scope = scopes.current();
      const [root] = await manager.query('SELECT pg_backend_pid() AS pid');
      if (++arrivals === 2) release();
      await barrier;
      const [participant] = await scopes.within(scope, () => source.query('SELECT pg_backend_pid() AS pid'));
      expect(participant.pid).toBe(root.pid);
      return root.pid;
    })));
    expect(new Set(pids).size).toBe(2);
    await expect(source.transaction(async () => {
      await scopes.within(undefined, () => source.getRepository(ownerB).save({ id: 4, value: 'independent' }));
      throw new Error('root failure');
    })).rejects.toThrow('root failure');
    expect(await source.getRepository(ownerB).count()).toBe(1);
  });
});
