import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { RecordAutomationRepairAttempts1791840000000 } from './1791840000000-RecordAutomationRepairAttempts';
import { DeduplicateRepairJobs1791850000000 } from './1791850000000-DeduplicateRepairJobs';
import { UsePlatformRepairPublishing1791880000000 } from './1791880000000-UsePlatformRepairPublishing';
import { OneRepairInvestigationPerBuild1791900000000 } from './1791900000000-OneRepairInvestigationPerBuild';
import { RetainHistoricalBuildCoverage1791910000000 } from './1791910000000-RetainHistoricalBuildCoverage';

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

  it('removes project publishing secrets and restores empty defaults on rollback', async () => {
    await runner.query(`CREATE TEMP TABLE automation_repair_settings (
      "projectId" integer PRIMARY KEY, "publisherToken" text,
      "autoPublishDraft" boolean NOT NULL DEFAULT false, "baseBranch" text
    ) ON COMMIT DROP`);
    await runner.query(`INSERT INTO automation_repair_settings VALUES (1, 'obsolete-encrypted-secret', true, 'master')`);
    const migration = new UsePlatformRepairPublishing1791880000000();
    await migration.up(runner);
    expect(await runner.query('SELECT * FROM automation_repair_settings')).toEqual([{ projectId: 1, baseBranch: 'master' }]);
    await migration.down(runner);
    expect(await runner.query('SELECT * FROM automation_repair_settings')).toEqual([{ projectId: 1, baseBranch: 'master', publisherToken: null, autoPublishDraft: false }]);
  });

  it('keeps one canonical report, archives duplicates, revokes workers and preserves PRs', async () => {
    await runner.query(`ALTER TABLE automation_repair_jobs ADD COLUMN "executionId" integer DEFAULT 1,
      ADD COLUMN "pullRequestUrl" text, ADD COLUMN triage jsonb, ADD COLUMN "leaseToken" text,
      ADD COLUMN "leaseExpiresAt" timestamp, ADD COLUMN "publicationLeaseToken" text,
      ADD COLUMN "publicationLeaseExpiresAt" timestamp, ADD COLUMN "publicationStatus" text DEFAULT 'off', ADD COLUMN "statusMessage" text`);
    await runner.query(`CREATE TEMP TABLE test_run_executions (id integer PRIMARY KEY, status text) ON COMMIT DROP`);
    await runner.query(`INSERT INTO test_run_executions VALUES (1,'failed')`);
    await runner.query(`CREATE TEMP TABLE test_run_ingests ("testRunExecutionId" integer, "createdAt" timestamp) ON COMMIT DROP`);
    await runner.query(`INSERT INTO test_run_ingests VALUES (1,NOW())`);
    await runner.query(`CREATE TEMP TABLE automation_repair_settings ("queueMode" text, "nextScheduledAt" timestamp) ON COMMIT DROP`);
    await runner.query(`INSERT INTO automation_repair_settings VALUES ('daily',NOW())`);
    await runner.query(`CREATE TEMP TABLE automation_repair_attempts ("jobId" integer, status text, phase text, "finishedAt" timestamp) ON COMMIT DROP`);
    await runner.query(`INSERT INTO automation_repair_attempts VALUES (2,'running','triaging',NULL)`);
    await runner.query(`UPDATE automation_repair_jobs SET "pullRequestUrl" = 'https://github.com/qa/tests/pull/17', "publicationStatus" = 'published' WHERE id = 3`);
    await runner.query(`UPDATE automation_repair_jobs SET "leaseToken" = 'old-worker' WHERE id = 2`);
    await runner.query(`ALTER TABLE automation_repair_jobs ADD COLUMN failures jsonb DEFAULT '[]'::jsonb`);
    await runner.query(`UPDATE automation_repair_jobs SET failures = '[{"itemId":1}]' WHERE id=3`);
    await runner.query(`UPDATE automation_repair_jobs SET failures = '[{"itemId":2}]' WHERE id=1`);
    const migration = new OneRepairInvestigationPerBuild1791900000000();
    await migration.up(runner);
    const coverage = new RetainHistoricalBuildCoverage1791910000000();
    await coverage.up(runner);
    expect((await runner.query('SELECT failures FROM automation_repair_jobs WHERE id=3'))[0].failures).toEqual([{itemId:1,legacyJobId:3},{itemId:2,legacyJobId:1}]);
    expect(await runner.query(`SELECT id, "archivedToJobId" FROM automation_repair_jobs ORDER BY id`)).toEqual([{id:1,archivedToJobId:3},{id:2,archivedToJobId:3},{id:3,archivedToJobId:null}]);
    expect((await runner.query(`SELECT status, "leaseToken" FROM automation_repair_jobs WHERE id = 2`))[0]).toEqual({status:'cancelled',leaseToken:null});
    expect((await runner.query(`SELECT "pullRequestUrl" FROM automation_repair_jobs WHERE id = 3`))[0].pullRequestUrl).toContain('/17');
    expect((await runner.query(`SELECT "repairReportsReadyAt" FROM test_run_executions`))[0].repairReportsReadyAt).toBeInstanceOf(Date);
    await runner.query('SAVEPOINT duplicate_build');
    await expect(runner.query(`INSERT INTO automation_repair_jobs (id,"dedupeKey","executionId",status) VALUES (4,'new-key',1,'queued')`)).rejects.toMatchObject({driverError:{code:'23505'}});
    await runner.query('ROLLBACK TO SAVEPOINT duplicate_build');
    await coverage.down(runner);
    expect((await runner.query('SELECT failures FROM automation_repair_jobs WHERE id=3'))[0].failures).toEqual([{itemId:1}]);
    await migration.down(runner);
    expect((await runner.query('SELECT COUNT(*)::integer AS count FROM automation_repair_jobs'))[0].count).toBe(3);
  });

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
