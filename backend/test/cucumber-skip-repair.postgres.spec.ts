import { randomUUID } from 'node:crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { RepairCucumberMigrationSkips1793600000000 as Repair } from '../src/platform/database/migrations/1793600000000-RepairCucumberMigrationSkips';
import { FlattenScenarioOutlineItems1761200000000 } from '../src/platform/database/migrations/1761200000000-FlattenScenarioOutlineItems';
import { AddTestRunTcRefIdentity1761200000001 } from '../src/platform/database/migrations/1761200000001-AddTestRunTcRefIdentity';

const url = process.env.MIGRATION_TEST_DATABASE_URL;
describe.skipIf(!url)('Cucumber skip schema reconciliation (owned PostgreSQL schema)', () => {
  let db: DataSource;
  let runner: QueryRunner;
  let schema: string;
  beforeEach(async () => {
    schema = `skip_repair_${randomUUID().replaceAll('-', '')}`;
    db = await new DataSource({ type: 'postgres', url, schema }).initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    runner = db.createQueryRunner();
    await runner.connect();
    await runner.query(`SET search_path TO "${schema}"`);
    await runner.query('CREATE TABLE projects (id integer PRIMARY KEY); CREATE TABLE users (id integer PRIMARY KEY)');
    await runner.query('INSERT INTO projects VALUES (1), (2); INSERT INTO users VALUES (1), (2)');
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    if (runner) await runner.release();
    if (db?.isInitialized) { await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await db.destroy(); }
  });
  const create = async (table: string, serial = true) => runner.query(`CREATE TABLE "${table}" (
    id ${serial ? 'serial' : 'integer'} PRIMARY KEY, "projectId" integer NOT NULL, "cucumberProjectId" varchar NOT NULL,
    "entityType" varchar NOT NULL, "entityId" varchar NOT NULL, reason text, "actorId" integer,
    "actorSub" varchar, "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp DEFAULT now())`);
  const insert = async (table: string, id: number, entityId: string, reason = 'Later', projectId = 1, actorId: number | null = 1) =>
    runner.query(`INSERT INTO "${table}" (id, "projectId", "cucumberProjectId", "entityType", "entityId", reason, "actorId", "actorSub") VALUES ($1,$2,'remote','scenario',$3,$4,$5,'fixture')`, [id, projectId, entityId, reason, actorId]);
  const migrate = async () => {
    await runner.startTransaction();
    try { await new Repair().up(runner); await runner.commitTransaction(); }
    catch (error) { await runner.rollbackTransaction(); throw error; }
  };
  for (const startingTable of ['cucumber_migration_skip', 'cucumber_migration_skips', null]) {
    it(`upgrades ${startingTable ?? 'neither table'}, retains IDs and allocates new IDs correctly`, async () => {
      if (startingTable) { await create(startingTable); await insert(startingTable, 50, 'source'); }
      await migrate();
      expect(await runner.hasTable('cucumber_migration_skips')).toBe(true);
      if (startingTable) expect(await runner.query('SELECT id, "entityId" FROM cucumber_migration_skips')).toEqual([{ id: 50, entityId: 'source' }]);
      const [next] = await runner.query(`INSERT INTO cucumber_migration_skips ("projectId", "cucumberProjectId", "entityType", "entityId") VALUES (1,'remote','scenario','new') RETURNING id`);
      expect(next.id).toBe(startingTable ? 51 : 1);
    });
  }
  it('merges dual tables without losing source rows, remaps ID collisions and retains noncolliding IDs', async () => {
    await create('cucumber_migration_skip'); await create('cucumber_migration_skips');
    await insert('cucumber_migration_skips', 10, 'canonical');
    await insert('cucumber_migration_skip', 10, 'collision');
    await insert('cucumber_migration_skip', 20, 'retained');
    await insert('cucumber_migration_skip', 30, 'canonical');
    await migrate();
    const rows = await runner.query('SELECT id, "entityId" FROM cucumber_migration_skips ORDER BY id');
    expect(rows).toEqual([{ id: 10, entityId: 'canonical' }, { id: 20, entityId: 'retained' }, { id: 31, entityId: 'collision' }]);
    expect(await runner.query('SELECT COUNT(*)::int AS count FROM cucumber_migration_skip_legacy_1793600000000')).toEqual([{ count: 3 }]);
    expect(await runner.hasTable('cucumber_migration_skip')).toBe(false);
    const [next] = await runner.query(`INSERT INTO cucumber_migration_skips ("projectId", "cucumberProjectId", "entityType", "entityId") VALUES (1,'remote','folder','new') RETURNING id`);
    expect(next.id).toBe(32);
  });
  it('rejects conflicting cross-table values and rolls back the whole merge', async () => {
    await create('cucumber_migration_skip'); await create('cucumber_migration_skips');
    await insert('cucumber_migration_skip', 1, 'same', 'Legacy reason');
    await insert('cucumber_migration_skips', 2, 'same', 'Different reason');
    await expect(migrate()).rejects.toThrow('conflicting logical keys');
    expect(await runner.query('SELECT reason FROM cucumber_migration_skip')).toEqual([{ reason: 'Legacy reason' }]);
    expect(await runner.query('SELECT reason FROM cucumber_migration_skips')).toEqual([{ reason: 'Different reason' }]);
    expect(await runner.hasTable('cucumber_migration_skip_legacy_1793600000000')).toBe(false);
  });
  it('rejects duplicate logical keys without deleting either row', async () => {
    await create('cucumber_migration_skip');
    await insert('cucumber_migration_skip', 1, 'same'); await insert('cucumber_migration_skip', 2, 'same');
    await expect(migrate()).rejects.toThrow('duplicate logical keys');
    expect(await runner.query('SELECT COUNT(*)::int AS count FROM cucumber_migration_skip')).toEqual([{ count: 2 }]);
    expect(await runner.hasTable('cucumber_migration_skips')).toBe(false);
  });
  for (const [projectId, actorId] of [[999, 1], [1, 999]]) {
    it(`rejects orphan relations (${projectId}, ${actorId}) without changing the source`, async () => {
      await create('cucumber_migration_skip'); await insert('cucumber_migration_skip', 1, 'orphan', 'Later', projectId, actorId);
      await expect(migrate()).rejects.toThrow('orphan project/actor');
      expect(await runner.hasTable('cucumber_migration_skip')).toBe(true);
    });
  }
  it('enforces scoped uniqueness, nulls deleted actors and cascades deleted projects', async () => {
    await create('cucumber_migration_skip'); await insert('cucumber_migration_skip', 1, 'same');
    await migrate();
    await expect(insert('cucumber_migration_skips', 2, 'same')).rejects.toMatchObject({ code: '23505' });
    await insert('cucumber_migration_skips', 3, 'same', 'Other project', 2);
    await runner.query('DELETE FROM users WHERE id=1');
    expect(await runner.query('SELECT "actorId" FROM cucumber_migration_skips')).toEqual([{ actorId: null }, { actorId: null }]);
    await runner.query('DELETE FROM projects WHERE id=1');
    expect(await runner.query('SELECT "projectId" FROM cucumber_migration_skips')).toEqual([{ projectId: 2 }]);
  });
  it('adds an owned sequence when a pre-existing plural table has no generated default', async () => {
    await create('cucumber_migration_skips', false); await insert('cucumber_migration_skips', 8, 'old');
    await migrate();
    const [row] = await runner.query(`INSERT INTO cucumber_migration_skips ("projectId", "cucumberProjectId", "entityType", "entityId") VALUES (1,'remote','scenario','new') RETURNING id`);
    expect(row.id).toBe(9);
  });
  it('rejects values exceeding the entity length instead of truncating preserved data', async () => {
    await create('cucumber_migration_skip');
    await insert('cucumber_migration_skip', 1, 'long-actor');
    await runner.query('UPDATE cucumber_migration_skip SET "actorSub"=$1', ['x'.repeat(513)]);
    await expect(migrate()).rejects.toMatchObject({ code: '22001' });
    expect(await runner.hasTable('cucumber_migration_skip')).toBe(true);
    expect(await runner.query('SELECT length("actorSub") AS length FROM cucumber_migration_skip')).toEqual([{ length: 513 }]);
  });
  it('refuses an unsafe automatic downgrade', async () => {
    await expect(new Repair().down()).rejects.toThrow('cannot be reversed automatically');
  });

  it('replays and reverses the frozen outline/reference migrations against persisted legacy snapshots', async () => {
    await runner.query(`CREATE TABLE test_cases (id integer PRIMARY KEY, "refId" varchar);
      CREATE TABLE test_run_snapshots (id integer PRIMARY KEY, "testCaseId" integer);
      CREATE TABLE test_run_items (id serial PRIMARY KEY, "testRunId" integer NOT NULL, "testRunExecutionId" integer NOT NULL,
        "testCaseId" integer, "testRunSnapshotId" integer, "snapshotTitle" text, "snapshotSteps" jsonb, "snapshotStepsList" jsonb,
        "snapshotTags" jsonb, "snapshotFolderId" integer, "executionStatus" varchar, "assignedTo" text, notes text,
        "stepStatuses" jsonb, "outlineExecutionStatuses" jsonb, "jiraTicketId" text, "jiraCommentId" text, "jiraPostedAt" timestamp,
        duration integer, "errorLog" text, "errorStack" text, "retryCount" integer DEFAULT 0, attachments jsonb, "createdAt" timestamp, "updatedAt" timestamp)`);
    await runner.query(`INSERT INTO test_cases VALUES (1,' @CASE-7 '); INSERT INTO test_run_snapshots VALUES (1,1)`);
    const content = 'Scenario Outline: search <country_code>\nGiven country <country_code>\nExamples:\n| countryCode |\n| ID |\n| SG |\n@legacy-trailing-tag';
    await runner.query(`INSERT INTO test_run_items ("testRunId", "testRunExecutionId", "testCaseId", "testRunSnapshotId", "snapshotTitle", "snapshotSteps", "snapshotTags", "executionStatus", "outlineExecutionStatuses")
      VALUES (7,9,1,1,'Legacy outline',$1,'[]','not_executed',$2)`, [JSON.stringify({ rawContent: content }), JSON.stringify([{ row: 0, status: 'passed' }, { row: 1, status: 'failed' }])]);
    const flatten = new FlattenScenarioOutlineItems1761200000000();
    const identity = new AddTestRunTcRefIdentity1761200000001();
    await runner.startTransaction();
    await flatten.up(runner); await identity.up(runner);
    await runner.commitTransaction();
    expect(await runner.query('SELECT "tcRefId", "executionStatus", "snapshotTitle" FROM test_run_items ORDER BY id')).toEqual([
      { tcRefId: null, executionStatus: 'completed', snapshotTitle: 'Legacy outline' },
      { tcRefId: 'CASE-7#0', executionStatus: 'passed', snapshotTitle: 'search ID' },
      { tcRefId: 'CASE-7#1', executionStatus: 'failed', snapshotTitle: 'search SG' },
    ]);
    expect(await runner.query('SELECT "snapshotRefId" FROM test_run_snapshots')).toEqual([{ snapshotRefId: 'CASE-7' }]);
    await runner.startTransaction();
    await identity.down(runner); await flatten.down(runner);
    await runner.commitTransaction();
    const [restored] = await runner.query('SELECT "snapshotSteps", "outlineExecutionStatuses" FROM test_run_items');
    expect(restored.snapshotSteps).toEqual({ rawContent: content });
    expect(restored.outlineExecutionStatuses).toEqual([{ row: 0, status: 'passed', name: 'search ID' }, { row: 1, status: 'failed', name: 'search SG' }]);
  });
});
