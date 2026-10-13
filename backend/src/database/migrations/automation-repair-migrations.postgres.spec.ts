import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { RecordAutomationRepairAttempts1791840000000 } from './1791840000000-RecordAutomationRepairAttempts';
import { DeduplicateRepairJobs1791850000000 } from './1791850000000-DeduplicateRepairJobs';

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('automation repair migrations (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url: databaseUrl, synchronize: false });
    await source.initialize();
  });
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    // All DDL/fixtures stay in this transaction's temporary schema.
    await runner.query('SET LOCAL search_path = pg_temp');
    await runner.query(`CREATE TEMP TABLE automation_repair_jobs (
      id integer PRIMARY KEY, "dedupeKey" varchar(255), "attemptCount" integer,
      "workerId" varchar(255), "createdAt" timestamp, "finishedAt" timestamp,
      status varchar(32), phase varchar(32), "sourceCommit" varchar(200),
      diagnosis text, "patchDiff" text, result jsonb
    ) ON COMMIT DROP`);
    await runner.query(`CREATE TEMP TABLE automation_repair_job_events (
      "jobId" integer, "createdAt" timestamp, message text
    ) ON COMMIT DROP`);
    await runner.query(`INSERT INTO automation_repair_jobs (id, "dedupeKey", "attemptCount", "createdAt", status, phase)
      VALUES (1, 'same-key', 1, '2026-10-12', 'failed', 'finished'),
      (2, 'same-key', 0, '2026-10-13', 'queued', 'queued'),
      (3, 'other-key', 2, '2026-10-11', 'patch_ready', 'finished')`);
    await runner.query(`INSERT INTO automation_repair_job_events VALUES (1, '2026-10-12 12:00:00', 'Repair worker claimed the job')`);
    await runner.query(`CREATE UNIQUE INDEX "UQ_automation_repair_active_dedupe" ON automation_repair_jobs ("dedupeKey") WHERE status IN ('queued', 'running')`);
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
  });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });

  it('backfills started jobs only, preserves unknown dates, and allows a queued job first attempt', async () => {
    await new RecordAutomationRepairAttempts1791840000000().up(runner);
    const rows = await runner.query(`SELECT "jobId", "attemptNumber", "startedAt", "runtimeMetadata", "sessionId" FROM automation_repair_attempts ORDER BY "jobId"`);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ jobId: 1, attemptNumber: 1, runtimeMetadata: null, sessionId: null });
    expect(rows[0].startedAt).toBeInstanceOf(Date);
    expect(rows[1]).toMatchObject({ jobId: 3, attemptNumber: 2, startedAt: null });
    await runner.query(`INSERT INTO automation_repair_attempts ("jobId", "attemptNumber", "startedAt", status, phase) VALUES (2, 1, NOW(), 'running', 'preparing')`);
    expect(await runner.query(`SELECT "attemptNumber" FROM automation_repair_attempts WHERE "jobId" = 2`)).toEqual([{ attemptNumber: 1 }]);
  });
  it('retains legacy duplicates and enforces dedupe for terminal jobs', async () => {
    const migration = new DeduplicateRepairJobs1791850000000();
    await migration.up(runner);
    expect(await runner.query(`SELECT id, "dedupeKey" FROM automation_repair_jobs ORDER BY id`)).toEqual([
      { id: 1, dedupeKey: 'same-key:legacy:1' }, { id: 2, dedupeKey: 'same-key' }, { id: 3, dedupeKey: 'other-key' },
    ]);
    await runner.query('SAVEPOINT duplicate_insert');
    await expect(runner.query(`INSERT INTO automation_repair_jobs (id, "dedupeKey", status) VALUES (4, 'other-key', 'failed')`)).rejects.toMatchObject({ driverError: { code: '23505' } });
    await runner.query('ROLLBACK TO SAVEPOINT duplicate_insert');
    await migration.down(runner);
    await runner.query(`INSERT INTO automation_repair_jobs (id, "dedupeKey", status) VALUES (4, 'other-key', 'failed')`);
    expect(await runner.query('SELECT COUNT(*)::int AS count FROM automation_repair_jobs')).toEqual([{ count: 4 }]);
  });
});
