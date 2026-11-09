import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataSource, type QueryRunner } from 'typeorm';
import { HungBuildCleanupExecutor } from './cleanup-hung-github-builds.executor';

const databaseUrl = process.env.TEST_RUN_CLEANUP_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;
const context = { scheduleId: 'cleanup', executionId: 'tick-1', attempt: 1, logger: {} as never };
const old = new Date('2026-10-01T00:00:00Z');
const recent = new Date('2026-10-25T23:00:00Z');
const now = new Date('2026-10-26T00:00:00Z');

describePostgres('HungBuildCleanupExecutor (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let executor: HungBuildCleanupExecutor;
  let query: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url: databaseUrl, synchronize: false, migrationsRun: false });
    await source.initialize();
  });

  beforeEach(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now.getTime());
    runner = source.createQueryRunner();
    await runner.startTransaction();
    // Every query resolves only to temporary fixtures, never application data.
    await runner.query('SET LOCAL search_path = pg_temp');
    await runner.query(`CREATE TEMP TABLE schedules (id text, "jobType" text, "projectId" integer) ON COMMIT DROP`);
    await runner.query(`INSERT INTO schedules VALUES ('cleanup', 'hung-build-cleanup', NULL)`);
    await runner.query(`CREATE TEMP TABLE test_runs (
      id integer PRIMARY KEY, "projectId" integer DEFAULT 1, "currentExecutionId" integer,
      "executionMode" text DEFAULT 'automated', status text DEFAULT 'completed',
      "finishedAt" timestamp, "updatedAt" timestamp
    ) ON COMMIT DROP`);
    await runner.query(`CREATE TEMP TABLE test_run_executions (
      id integer PRIMARY KEY, "testRunId" integer, "executionIndex" integer DEFAULT 1,
      status text, "createdAt" timestamp, "startedAt" timestamp, "updatedAt" timestamp,
      "finishedAt" timestamp, "githubRunId" text DEFAULT 'github-1', "callbackReceivedAt" timestamp
    ) ON COMMIT DROP`);
    await runner.query(`CREATE TEMP TABLE audit_logs (
      "entityType" text, "entityId" integer, "projectId" integer, action text,
      "actorId" integer, "actorSub" text, diff jsonb
    ) ON COMMIT DROP`);
    query = vi.fn((sql: string, params?: unknown[]) => runner.query(sql, params));
    executor = new HungBuildCleanupExecutor({
      query,
      transaction: async (work: Function) => {
        await runner.query('SAVEPOINT cleanup_row');
        try {
          const result = await work(runner.manager);
          await runner.query('RELEASE SAVEPOINT cleanup_row');
          return result;
        } catch (error) {
          await runner.query('ROLLBACK TO SAVEPOINT cleanup_row');
          throw error;
        }
      },
    } as never);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
  });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });

  async function addRun(id: number, currentExecutionId: number, executionMode = 'automated') {
    await runner.query(`INSERT INTO test_runs (id, "currentExecutionId", "executionMode") VALUES ($1, $2, $3)`,
      [id, currentExecutionId, executionMode]);
  }
  async function addBuild(id: number, runId: number, status = 'pending', updatedAt = old,
    startedAt: Date | null = old, finishedAt: Date | null = null) {
    await runner.query(`INSERT INTO test_run_executions
      (id, "testRunId", status, "createdAt", "startedAt", "updatedAt", "finishedAt")
      VALUES ($1, $2, $3, $4, $5, $6, $7)`, [id, runId, status, old, startedAt, updatedAt, finishedAt]);
  }

  it('expires current and historical builds, preserving a newer run and GitHub evidence', async () => {
    await addRun(1, 2);
    await addBuild(1, 1);
    await addBuild(2, 1, 'completed', old, old, old);
    await addRun(2, 3);
    await addBuild(3, 2, 'running');
    await addRun(3, 4);
    await addBuild(4, 3, 'ingesting', old, null);

    expect(await executor.execute({}, context)).toMatchObject({ scanned: 3, timedOut: 3, currentRunsUpdated: 2 });
    const builds = await runner.query('SELECT id, status, "finishedAt", "githubRunId" FROM test_run_executions ORDER BY id');
    expect(builds.map((b: any) => b.status)).toEqual(['timed_out', 'completed', 'timed_out', 'timed_out']);
    expect(builds.every((b: any) => b.finishedAt && b.githubRunId === 'github-1')).toBe(true);
    expect(await runner.query('SELECT status FROM test_runs ORDER BY id'))
      .toEqual([{ status: 'completed' }, { status: 'timed_out' }, { status: 'timed_out' }]);
    const audit = await runner.query('SELECT diff FROM audit_logs');
    expect(audit).toHaveLength(3);
    expect(audit[0].diff).toMatchObject({ action: 'scheduled_hung_build_cleanup', executionId: 1,
      scheduleExecutionId: 'tick-1', changes: { status: { old: 'pending', new: 'timed_out' } } });
    expect(await executor.execute({}, context)).toMatchObject({ scanned: 0, timedOut: 0 });
  });

  it('protects manual, draft, terminal, recent, and recently updated executions', async () => {
    await addRun(1, 1, 'manual');
    await addBuild(1, 1);
    await addRun(2, 2);
    for (const [index, status] of ['created', 'not_started', 'completed', 'failed', 'timed_out', 'partial'].entries()) {
      await addBuild(index + 2, 2, status);
    }
    await addBuild(8, 2, 'pending', recent);
    await addBuild(9, 2, 'running', old, recent);
    await addBuild(10, 2, 'ingesting', old, old, old);
    await addBuild(11, 2, 'pending', new Date(now.getTime() - 24 * 3600000));
    expect(await executor.execute({}, context)).toMatchObject({ scanned: 0, timedOut: 0 });
    expect(await runner.query('SELECT * FROM audit_logs')).toEqual([]);
  });

  it('honors a configured age threshold', async () => {
    await addRun(1, 1);
    const thirtyHoursAgo = new Date(now.getTime() - 30 * 3600000);
    await addBuild(1, 1, 'pending', thirtyHoursAgo, thirtyHoursAgo);
    expect(await executor.execute({ maxAgeHours: 48 }, context)).toMatchObject({ timedOut: 0 });
    expect(await executor.execute({ maxAgeHours: 24 }, context)).toMatchObject({ timedOut: 1 });
  });

  it('rechecks a candidate completed by an ingest after the initial scan', async () => {
    await addRun(1, 1);
    await addBuild(1, 1);
    query.mockImplementation(async (sql: string, params?: unknown[]) => {
      const rows = await runner.query(sql, params);
      if (sql.includes('SELECT e.id, e."testRunId"') && rows.length) {
        await runner.query(`UPDATE test_run_executions SET status = 'completed', "finishedAt" = $1 WHERE id = 1`, [now]);
      }
      return rows;
    });
    expect(await executor.execute({}, context)).toMatchObject({ scanned: 1, timedOut: 0, skipped: 1 });
    expect(await runner.query('SELECT status FROM test_run_executions')).toEqual([{ status: 'completed' }]);
  });

  it('rolls back the status changes when the audit write fails', async () => {
    await addRun(1, 1);
    await addBuild(1, 1);
    await runner.query(`ALTER TABLE audit_logs ADD CONSTRAINT reject_audit CHECK (false)`);
    await expect(executor.execute({}, context)).rejects.toThrow();
    expect(await runner.query('SELECT status FROM test_run_executions')).toEqual([{ status: 'pending' }]);
    expect(await runner.query('SELECT status FROM test_runs')).toEqual([{ status: 'completed' }]);
  });

  it('cleans more than one batch without skipping candidates', async () => {
    await addRun(1, 105);
    await runner.query(`INSERT INTO test_run_executions
      (id, "testRunId", status, "createdAt", "startedAt", "updatedAt")
      SELECT n, 1, 'pending', $1, $1, $1 FROM generate_series(1, 105) n`, [old]);
    expect(await executor.execute({}, context)).toMatchObject({ scanned: 105, timedOut: 105, currentRunsUpdated: 1 });
  });

  it('rejects project-scoped schedules', async () => {
    await runner.query(`UPDATE schedules SET "projectId" = 1`);
    await expect(executor.execute({}, context)).rejects.toThrow('requires a global schedule');
  });
});
