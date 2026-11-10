import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { AddStepIdentityToTestRunArtifacts1791417600000 } from './1791417600000-AddStepIdentityToTestRunArtifacts';
import { AddSnapshotBackgroundToTestRuns1791504000000 } from './1791504000000-AddSnapshotBackgroundToTestRuns';
import { NormalizeTestRunStepStatuses1791600000000 } from './1791600000000-NormalizeTestRunStepStatuses';

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

const statuses = [
  { index: 0, status: 'passed', stepKey: 'given i sign in#0', stepName: 'Given I sign in', stepIdentityCount: 1 },
  {
    index: 1, status: 'failed', allureStatus: 'failed',
    message: 'Expected "Oct 08" but received "Oct 8"',
    trace: 'AssertionError: date mismatch\n  at verifyDate (steps.py:42)',
    futureField: { preserve: true },
  },
  { index: 2, status: 'skipped', allureStatus: 'skipped' },
];

const fixtures = [
  { id: 1, value: statuses, type: 'array' },
  { id: 2, value: JSON.stringify(statuses), type: 'string', normalized: statuses },
  { id: 3, value: '[]', type: 'string', normalized: [] },
  { id: 4, value: [], type: 'array' },
  { id: 5, value: null, type: null, sqlNull: true },
  { id: 6, value: '{invalid', type: 'string', warning: true },
  { id: 7, value: '{"index":0}', type: 'string', warning: true },
  { id: 8, value: 'null', type: 'string', warning: true },
  { id: 9, value: { index: 0, status: 'passed' }, type: 'object' },
  { id: 10, value: true, type: 'boolean' },
  { id: 11, value: null, type: 'null' },
  // JSON syntax can be valid while its contents cannot be stored as jsonb.
  { id: 12, value: String.raw`["\u0000"]`, type: 'string', warning: true },
  { id: 13, value: '[1e1000000000]', type: 'string', warning: true },
  { id: 14, value: [null, 42, { legacy: true }], type: 'array' },
  { id: 15, value: JSON.stringify(JSON.stringify(statuses)), type: 'string', warning: true },
  { id: 16, value: '42', type: 'string', warning: true },
];

describePostgres('test run migrations (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let connection: { on: Function; removeListener: Function };
  let warnings: string[];
  const onNotice = (notice: { severity: string; message: string }) => {
    if (notice.severity === 'WARNING') warnings.push(notice.message);
  };
  const migration = new NormalizeTestRunStepStatuses1791600000000();

  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url: databaseUrl, synchronize: false, migrationsRun: false });
    await source.initialize();
  });

  beforeEach(async () => {
    warnings = [];
    runner = source.createQueryRunner();
    connection = await runner.connect();
    connection.on('notice', onNotice);
    await runner.startTransaction();
    // Missing fixtures must fail rather than resolve to application tables.
    await runner.query('SET LOCAL search_path = pg_temp');
    await runner.query(`CREATE TEMP TABLE test_run_items (
      id integer PRIMARY KEY, "stepStatuses" jsonb,
      "executionStatus" text DEFAULT 'failed', "errorLog" text DEFAULT 'scenario failure',
      "errorStack" text DEFAULT 'scenario trace', notes text DEFAULT 'historical notes'
    ) ON COMMIT DROP`);
    await runner.query('CREATE TEMP TABLE test_run_artifacts (id integer PRIMARY KEY) ON COMMIT DROP');
    await runner.query('CREATE TEMP TABLE test_run_snapshots (id integer PRIMARY KEY) ON COMMIT DROP');
    for (const fixture of fixtures) {
      await runner.query('INSERT INTO test_run_items (id, "stepStatuses") VALUES ($1, $2::jsonb)', [
        fixture.id, 'sqlNull' in fixture ? null : JSON.stringify(fixture.value),
      ]);
    }
  });

  afterEach(async () => {
    if (!runner) return;
    try {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
    } finally {
      connection?.removeListener('notice', onNotice);
      await runner.release();
    }
  });

  afterAll(async () => {
    if (source?.isInitialized) await source.destroy();
  });

  async function readRows() {
    return runner.query(`SELECT id, "stepStatuses", jsonb_typeof(to_jsonb("stepStatuses")) AS type,
      "executionStatus", "errorLog", "errorStack", notes FROM test_run_items ORDER BY id`);
  }

  async function readColumns(table: string) {
    return runner.query(`SELECT attname AS name, format_type(atttypid, atttypmod) AS type,
      NOT attnotnull AS nullable FROM pg_attribute
      WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum`, [table]);
  }

  async function useLegacyTextColumn() {
    await runner.query(`ALTER TABLE test_run_items ALTER COLUMN "stepStatuses" TYPE text USING CASE
      WHEN jsonb_typeof("stepStatuses") = 'string' THEN "stepStatuses" #>> '{}'
      ELSE "stepStatuses"::text END`);
  }

  function decodeContents(row: { stepStatuses: unknown; type: string | null }) {
    if (row.type !== 'string') return row.stepStatuses;
    try { return JSON.parse(row.stepStatuses as string); }
    catch { return row.stepStatuses; }
  }

  it('normalizes encoded arrays, preserves other values, and reports skipped IDs', async () => {
    const before = await readRows();
    await migration.up(runner);
    const after = await readRows();
    for (const [index, fixture] of fixtures.entries()) {
      const expected = 'normalized' in fixture ? fixture.normalized : fixture.value;
      expect(after[index]).toEqual({
        ...before[index], stepStatuses: expected,
        type: 'normalized' in fixture ? 'array' : fixture.type,
      });
      if ('warning' in fixture) {
        expect(warnings.some((message) => message.includes(`test run item ${fixture.id}:`))).toBe(true);
      }
    }
    expect(warnings).toHaveLength(fixtures.filter((fixture) => 'warning' in fixture).length);
    await migration.up(runner);
    expect(await readRows()).toEqual(after);
  });

  it('preserves contents across up, down, up and makes new arrays readable by the old reader', async () => {
    await migration.up(runner);
    await runner.query('INSERT INTO test_run_items (id, "stepStatuses") VALUES (99, $1::jsonb)', [JSON.stringify(statuses)]);
    const normalized = await readRows();
    await migration.down(runner);
    expect(await readColumns('test_run_items')).toContainEqual({ name: 'stepStatuses', type: 'text', nullable: true });
    const downgraded = await readRows();
    for (const [index, row] of normalized.entries()) {
      if (row.type === 'string' || row.type === null) {
        expect(downgraded[index]).toEqual(row);
      } else {
        expect(downgraded[index].type).toBe('string');
        // This is the reader used by the previous frontend release.
        expect(JSON.parse(downgraded[index].stepStatuses)).toEqual(row.stepStatuses);
        expect({ ...downgraded[index], stepStatuses: row.stepStatuses, type: row.type }).toEqual(row);
      }
    }
    await migration.down(runner);
    expect(await readRows()).toEqual(downgraded);
    await migration.up(runner);
    const upgraded = await readRows();
    for (const [index, row] of normalized.entries()) {
      expect(decodeContents(upgraded[index])).toEqual(decodeContents(row));
      if (row.type === 'array') expect(upgraded[index]).toEqual(row);
    }
  });

  it('converts a legacy text column, preserving invalid evidence and unrelated fields', async () => {
    await useLegacyTextColumn();
    const before = await readRows();
    await migration.up(runner);
    expect(await readColumns('test_run_items')).toContainEqual({ name: 'stepStatuses', type: 'jsonb', nullable: true });
    const after = await readRows();
    for (const [index, fixture] of fixtures.entries()) {
      const array = fixture.type === 'array' || 'normalized' in fixture;
      const expected = array ? JSON.parse(before[index].stepStatuses) : before[index].stepStatuses;
      expect(after[index]).toEqual({
        ...before[index], stepStatuses: expected,
        type: array ? 'array' : before[index].type,
      });
      if (!array && expected !== null) {
        expect(warnings.some((message) => message.includes(`test run item ${fixture.id}:`))).toBe(true);
      }
    }
    await migration.up(runner);
    expect(await readRows()).toEqual(after);
  });

  it('round-trips text evidence and supports legacy writes after downgrade', async () => {
    await useLegacyTextColumn();
    const before = await readRows();
    await migration.up(runner);
    const normalized = await readRows();
    await migration.down(runner);
    const downgraded = await readRows();
    for (const [index, row] of before.entries()) {
      expect(decodeContents(downgraded[index])).toEqual(decodeContents(row));
      expect({ ...downgraded[index], stepStatuses: row.stepStatuses }).toEqual(row);
    }
    await runner.query('INSERT INTO test_run_items (id, "stepStatuses") VALUES (99, $1)', [JSON.stringify(statuses)]);
    const written = (await readRows()).find((row) => row.id === 99);
    expect(written.type).toBe('string');
    expect(JSON.parse(written.stepStatuses)).toEqual(statuses);
    await migration.down(runner);
    expect((await readRows()).find((row) => row.id === 99)).toEqual(written);
    await migration.up(runner);
    const upgraded = await readRows();
    expect(upgraded.filter((row) => row.id !== 99)).toEqual(normalized);
    expect(upgraded.find((row) => row.id === 99)).toMatchObject({ stepStatuses: statuses, type: 'array' });
  });

  it('rejects unsupported column types rather than silently skipping schema drift', async () => {
    await runner.query('ALTER TABLE test_run_items ALTER COLUMN "stepStatuses" TYPE varchar');
    await expect(migration.up(runner)).rejects.toThrow('Unsupported test_run_items.stepStatuses column type');
  });

  it('propagates unexpected write errors', async () => {
    await runner.query(`CREATE FUNCTION pg_temp.reject_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'unexpected write failure' USING ERRCODE = '23514'; END $$`);
    await runner.query(`CREATE TRIGGER reject_write BEFORE UPDATE ON test_run_items
      FOR EACH ROW EXECUTE FUNCTION pg_temp.reject_write()`);
    await expect(migration.up(runner)).rejects.toMatchObject({ driverError: { code: '23514' } });
  });

  it('preserves a value changed after the migration cursor selected it', async () => {
    const newer = [{ index: 0, status: 'failed', message: 'newer result' }];
    await runner.query('CREATE TEMP TABLE status_update_started (started boolean) ON COMMIT DROP');
    await runner.query(`CREATE FUNCTION pg_temp.change_pending_result() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.id IN (2, 3) AND pg_trigger_depth() = 1 AND NOT EXISTS (SELECT 1 FROM status_update_started) THEN
          INSERT INTO status_update_started VALUES (true);
          UPDATE test_run_items SET "stepStatuses" = to_jsonb('[{"index":0,"status":"failed","message":"newer result"}]'::text)
          WHERE id IN (2, 3) AND id <> NEW.id;
        END IF;
        RETURN NEW;
      END $$`);
    await runner.query(`CREATE TRIGGER change_pending_result BEFORE UPDATE ON test_run_items
      FOR EACH ROW EXECUTE FUNCTION pg_temp.change_pending_result()`);
    await migration.up(runner);
    const rows = (await readRows()).filter((row) => row.id === 2 || row.id === 3);
    const pending = rows.find((row) => row.type === 'string');
    expect(pending).toBeDefined();
    expect(JSON.parse(pending.stepStatuses)).toEqual(newer);
    expect(rows.filter((row) => row.type === 'array')).toHaveLength(1);
  });

  it('adds nullable identity and background columns and reverses only those schema additions', async () => {
    const before = await readRows();
    await runner.query('INSERT INTO test_run_artifacts (id) VALUES (1)');
    await runner.query('INSERT INTO test_run_snapshots (id) VALUES (1)');
    const artifacts = new AddStepIdentityToTestRunArtifacts1791417600000();
    const backgrounds = new AddSnapshotBackgroundToTestRuns1791504000000();
    await artifacts.up(runner);
    await backgrounds.up(runner);
    expect(await readColumns('test_run_artifacts')).toEqual(expect.arrayContaining([
      { name: 'stepKey', type: 'text', nullable: true },
      { name: 'stepIdentityCount', type: 'integer', nullable: true },
    ]));
    for (const table of ['test_run_items', 'test_run_snapshots']) {
      expect(await readColumns(table)).toContainEqual({ name: 'snapshotBackground', type: 'text', nullable: true });
      expect(await runner.query(`SELECT "snapshotBackground" FROM ${table}`)).toEqual(
        expect.arrayContaining([{ snapshotBackground: null }]),
      );
    }
    expect(await runner.query('SELECT "stepKey", "stepIdentityCount" FROM test_run_artifacts')).toEqual([
      { stepKey: null, stepIdentityCount: null },
    ]);
    await backgrounds.down(runner);
    await artifacts.down(runner);
    expect(await readColumns('test_run_artifacts')).toEqual([{ name: 'id', type: 'integer', nullable: false }]);
    expect(await readColumns('test_run_snapshots')).toEqual([{ name: 'id', type: 'integer', nullable: false }]);
    expect((await readColumns('test_run_items')).some((column) => column.name === 'snapshotBackground')).toBe(false);
    expect(await readRows()).toEqual(before);
  });
});
