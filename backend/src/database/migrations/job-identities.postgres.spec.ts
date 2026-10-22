import { DataSource, type QueryRunner } from 'typeorm';
import { PersistExecutionLayoutJobIds1791700000000 } from './1791700000000-PersistExecutionLayoutJobIds';
import { finalizeExecutionLayoutForSave, normalizeExecutionLayout } from '@testsaurus/shared';

const url = process.env.MIGRATION_TEST_DATABASE_URL;
describe.skipIf(!url)('Persisted job identities (PostgreSQL)', () => {
  let source: DataSource; let runner: QueryRunner;
  const migration = new PersistExecutionLayoutJobIds1791700000000();
  beforeAll(async () => { source = new DataSource({ type: 'postgres', url, synchronize: false }); await source.initialize(); });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });
  beforeEach(async () => {
    runner = source.createQueryRunner(); await runner.connect(); await runner.startTransaction();
    await runner.query('SET LOCAL search_path = pg_temp');
    await runner.query('CREATE TEMP TABLE test_run_automation_configs ("testRunId" integer PRIMARY KEY, "executionLayout" jsonb, version integer DEFAULT 1, "updatedAt" timestamp DEFAULT NOW()) ON COMMIT DROP');
    await runner.query('CREATE TEMP TABLE test_run_executions (id integer PRIMARY KEY, snapshot jsonb) ON COMMIT DROP');
  });
  afterEach(async () => { await runner.rollbackTransaction(); await runner.release(); });

  it('persists unique IDs once for legacy jobs and keeps explicit IDs, layout data and snapshots', async () => {
    const job = { name: 'Legacy', phase: 'P2', env: [{ key: 'NV_SYSTEM_ID', value: 'checkout' }], assignments: [{ testCaseId: 11 }] };
    const layout = { planKey: 'legacy', planEnv: [], jobs: [job, { ...job, name: 'Saved', id: 'keep-me' }, { ...job, name: 'Duplicate', id: 'keep-me' }] };
    await runner.query('INSERT INTO test_run_automation_configs ("testRunId", "executionLayout") VALUES (5, $1::jsonb),(6,NULL)', [JSON.stringify(layout)]);
    await runner.query('INSERT INTO test_run_executions (id,snapshot) VALUES (1,$1::jsonb)', [JSON.stringify(layout)]);
    await migration.up(runner);
    const [row] = await runner.query('SELECT * FROM test_run_automation_configs WHERE "testRunId"=5');
    const ids = row.executionLayout.jobs.map((entry: any) => entry.id);
    expect(new Set(ids).size).toBe(3); expect(ids[0]).toMatch(/^job-/); expect(ids[1]).toBe('keep-me');
    expect(row.version).toBe(2);
    expect(row.executionLayout.jobs.map(({ id, ...entry }: any) => entry)).toEqual(layout.jobs.map(({ id, ...entry }: any) => entry));
    expect((await runner.query('SELECT snapshot FROM test_run_executions'))[0].snapshot).toEqual(layout);
    await migration.up(runner);
    expect((await runner.query('SELECT version FROM test_run_automation_configs WHERE "testRunId"=5'))[0].version).toBe(2);
    expect((await runner.query('SELECT "executionLayout" FROM test_run_automation_configs WHERE "testRunId"=6'))[0].executionLayout).toBeNull();
  });

  it('keeps a bookmarked saved identity through rename, reordering and later saves', async () => {
    const layout = { planKey: 'legacy', planEnv: [], jobs: [
      { name: 'First', phase: 'P2', env: [], assignments: [{ testCaseId: 1 }] },
      { name: 'Second', phase: 'P2', env: [], assignments: [{ testCaseId: 2 }] },
    ] };
    await runner.query('INSERT INTO test_run_automation_configs ("testRunId", "executionLayout") VALUES (5,$1::jsonb)', [JSON.stringify(layout)]);
    await migration.up(runner);
    const stored = (await runner.query('SELECT "executionLayout" FROM test_run_automation_configs'))[0].executionLayout;
    const bookmarked = stored.jobs[0].id;
    stored.jobs[0].name = 'Renamed'; stored.jobs.reverse();
    const saved = finalizeExecutionLayoutForSave(stored, '7', 'api');
    await runner.query('UPDATE test_run_automation_configs SET "executionLayout"=$1::jsonb', [JSON.stringify(saved)]);
    await migration.up(runner);
    const reloaded = normalizeExecutionLayout((await runner.query('SELECT "executionLayout" FROM test_run_automation_configs'))[0].executionLayout);
    expect(reloaded.jobs.find((entry) => entry.id === bookmarked)?.name).toBe('Renamed');
    expect(reloaded.jobs.find((entry) => entry.id === bookmarked)?.assignments).toEqual([{ testCaseId: 1 }]);
  });
});
