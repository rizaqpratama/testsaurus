import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DataSource, MigrationExecutor, type QueryRunner } from 'typeorm';
import { AutomationRepairJob } from '../../automation-repairs/automation-repair-job.entity';
import { AutomationRepairAttempt } from '../../automation-repairs/automation-repair-attempt.entity';
import { AutomationRepairJobEvent } from '../../automation-repairs/automation-repair-job-event.entity';
import { AutomationRepairSettingsEntity, AutomationRepairWorker } from '../../automation-repairs/automation-repair-settings.entity';
import { CreateAutomationRepairJobs1791700000000 } from './1791700000000-CreateAutomationRepairJobs';

const databaseUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('first repair deployment (PostgreSQL)', () => {
  let source: DataSource;
  let runner: QueryRunner;
  let schema: string;
  const migration = new CreateAutomationRepairJobs1791700000000();

  beforeAll(async () => {
    source = new DataSource({ type: 'postgres', url: databaseUrl, synchronize: false,
      entities: [AutomationRepairJob, AutomationRepairAttempt, AutomationRepairJobEvent,
        AutomationRepairSettingsEntity, AutomationRepairWorker],
      migrations: [CreateAutomationRepairJobs1791700000000] });
    await source.initialize();
  });
  beforeEach(async () => {
    runner = source.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    schema = `repair_migration_${randomUUID().replaceAll('-', '')}`;
    // TypeORM resolves unqualified migration ledgers from its configured schema,
    // independently of the transaction's search_path.
    source.setOptions({ schema });
    // Never use the application's public tables or migration ledger.
    await runner.query(`CREATE SCHEMA "${schema}"`);
    await runner.query(`SET LOCAL search_path = "${schema}"`);
    await runner.query('CREATE TABLE projects (id integer PRIMARY KEY)');
    await runner.query('CREATE TABLE test_runs (id integer PRIMARY KEY, title text)');
    await runner.query('CREATE TABLE test_run_executions (id integer PRIMARY KEY, status text)');
    await runner.query('CREATE TABLE test_run_ingests ("testRunExecutionId" integer, "createdAt" timestamp, evidence jsonb)');
    await runner.query('INSERT INTO projects VALUES (1)');
    await runner.query(`INSERT INTO test_runs VALUES (1, 'Existing run')`);
    await runner.query(`INSERT INTO test_run_executions VALUES (1,'failed'), (2,'completed'), (3,'running'), (4,'failed')`);
    await runner.query(`INSERT INTO test_run_ingests VALUES
      (1,'2026-10-01','{"screenshot":"first.png"}'), (1,'2026-10-02','{"screenshot":"latest.png"}'),
      (2,'2026-10-03','{}'), (3,'2026-10-04','{}')`);
  });
  afterEach(async () => {
    if (runner?.isTransactionActive) await runner.rollbackTransaction();
    await runner?.release();
    source.setOptions({ schema: undefined });
  });
  afterAll(async () => { if (source?.isInitialized) await source.destroy(); });

  const createJob = async (dedupeKey = 'build-1', executionId = 1, archivedToJobId: number | null = null) => {
    const [job] = await runner.query(`INSERT INTO automation_repair_jobs
      ("projectId", "testRunId", "executionId", "createdByUserId", "dedupeKey", "repositoryOwner", "repositoryName", failures, "archivedToJobId")
      VALUES (1,1,$1,1,$2,'team','tests','[]',$3) RETURNING *`, [executionId, dedupeKey, archivedToJobId]);
    return job;
  };
  const rejectsConstraint = async (operation: () => Promise<unknown>, code: string, constraint?: string) => {
    await runner.query('SAVEPOINT expected_constraint');
    await expect(operation()).rejects.toMatchObject({ driverError: { code, ...(constraint ? { constraint } : {}) } });
    await runner.query('ROLLBACK TO SAVEPOINT expected_constraint');
  };

  it('creates exactly the current entity columns and types without obsolete repair objects', async () => {
    await migration.up(runner);
    const tables = await runner.query(`SELECT table_name FROM information_schema.tables
      WHERE table_schema=$1 AND table_name LIKE 'automation_repair_%' ORDER BY table_name`, [schema]);
    expect(tables.map((row) => row.table_name)).toEqual(source.entityMetadatas.map((entity) => entity.tableName).sort());
    for (const entity of source.entityMetadatas) {
      const columns = await runner.query(`SELECT column_name, is_nullable, data_type, character_maximum_length
        FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2 ORDER BY column_name`, [schema, entity.tableName]);
      const expected = entity.columns.map((column) => ({
        column_name: column.databaseName,
        is_nullable: column.isNullable ? 'YES' : 'NO',
        data_type: source.driver.normalizeType(column) === 'timestamp' ? 'timestamp without time zone'
          : source.driver.normalizeType(column) === 'character varying' ? 'character varying' : source.driver.normalizeType(column),
        character_maximum_length: column.length ? Number(column.length) : null,
      })).sort((a, b) => a.column_name.localeCompare(b.column_name));
      expect(columns.sort((a, b) => a.column_name.localeCompare(b.column_name)), entity.tableName).toEqual(expected);
    }
  });

  it('preserves existing test evidence and marks only ingested terminal executions ready', async () => {
    const ingests = await runner.query('SELECT * FROM test_run_ingests ORDER BY "createdAt"');
    await migration.up(runner);
    expect(await runner.query('SELECT * FROM test_runs')).toEqual([{ id: 1, title: 'Existing run', repairAgentEnabled: false }]);
    expect(await runner.query('SELECT * FROM test_run_ingests ORDER BY "createdAt"')).toEqual(ingests);
    const executions = await runner.query('SELECT * FROM test_run_executions ORDER BY id');
    expect(executions).toEqual([
      { id: 1, status: 'failed', repairReportsReadyAt: expect.any(Date) },
      { id: 2, status: 'completed', repairReportsReadyAt: expect.any(Date) },
      { id: 3, status: 'running', repairReportsReadyAt: null },
      { id: 4, status: 'failed', repairReportsReadyAt: null },
    ]);
    expect(executions[0].repairReportsReadyAt.getTime()).toBe(ingests[1].createdAt.getTime());
    expect(executions[1].repairReportsReadyAt.getTime()).toBe(ingests[2].createdAt.getTime());
  });

  it('starts with opt-in repair and manual publication defaults', async () => {
    await migration.up(runner);
    const [settings] = await runner.query('INSERT INTO automation_repair_settings ("projectId") VALUES (1) RETURNING *');
    expect(settings).toEqual({ projectId: 1, baseBranch: '', sourceMode: 'latest_branch', queueMode: 'manual',
      dailyTime: '02:00', timeZone: 'UTC', scheduledByUserId: null, nextScheduledAt: null,
      lastScheduledAt: null, scheduleError: null, updatedAt: expect.any(Date) });
    expect(await createJob()).toMatchObject({ sourceCommit: null, executionCommit: null, sourceMode: 'execution_commit',
      protocolVersion: 1, trigger: 'manual', archivedToJobId: null, buildState: null,
      publicationStatus: 'off', publicationRequestedAt: null, publicationLeaseToken: null,
      status: 'queued', phase: 'queued', attemptCount: 0, recoveryCount: 0, createdAt: expect.any(Date) });
  });

  it('enforces terminal dedupe, one canonical investigation per build, and unique attempts', async () => {
    await migration.up(runner);
    const first = await createJob();
    await runner.query(`UPDATE automation_repair_jobs SET status='failed' WHERE id=$1`, [first.id]);
    await rejectsConstraint(() => createJob('build-1', 2), '23505', 'UQ_automation_repair_dedupe');
    await rejectsConstraint(() => createJob('another-key', 1), '23505', 'UQ_repair_execution');
    // Historical archived reports may share the execution with its canonical report.
    expect(await createJob('archived-key', 1, first.id)).toMatchObject({ archivedToJobId: first.id });
    await runner.query(`INSERT INTO automation_repair_attempts ("jobId","attemptNumber",status,phase) VALUES ($1,1,'running','preparing')`, [first.id]);
    await rejectsConstraint(() => runner.query(`INSERT INTO automation_repair_attempts ("jobId","attemptNumber",status,phase)
      VALUES ($1,1,'failed','finished')`, [first.id]), '23505', 'UQ_automation_repair_attempt_job_number');
    const indexes = await runner.query('SELECT indexname FROM pg_indexes WHERE schemaname=$1', [schema]);
    expect(indexes.map((row) => row.indexname)).toEqual(expect.arrayContaining([
      'IDX_automation_repair_status_created', 'IDX_automation_repair_run_execution_created',
      'IDX_automation_repair_publication', 'IDX_automation_repair_event_job_created',
    ]));
  });

  it('enforces foreign keys and cascades child records when a parent is removed', async () => {
    await migration.up(runner);
    await rejectsConstraint(() => createJob('missing-execution', 999), '23503');
    await rejectsConstraint(() => createJob('missing-archive', 1, 999), '23503');
    const job = await createJob();
    await runner.query('INSERT INTO automation_repair_settings ("projectId") VALUES (1)');
    await runner.query(`INSERT INTO automation_repair_job_events ("jobId",phase,message) VALUES ($1,'queued','Queued')`, [job.id]);
    await runner.query(`INSERT INTO automation_repair_attempts ("jobId","attemptNumber",status,phase) VALUES ($1,1,'running','preparing')`, [job.id]);
    for (const parent of ['projects', 'test_runs', 'test_run_executions']) {
      await runner.query('SAVEPOINT parent_delete');
      await runner.query(`DELETE FROM ${parent} WHERE id=1`);
      for (const table of ['automation_repair_jobs', 'automation_repair_job_events', 'automation_repair_attempts']) {
        expect(await runner.query(`SELECT COUNT(*)::integer AS count FROM ${table}`)).toEqual([{ count: 0 }]);
      }
      if (parent === 'projects') expect(await runner.query('SELECT * FROM automation_repair_settings')).toEqual([]);
      await runner.query('ROLLBACK TO SAVEPOINT parent_delete');
    }
  });

  it('rolls back only the repair feature and can be reapplied without losing test data', async () => {
    const ingests = await runner.query('SELECT * FROM test_run_ingests ORDER BY "createdAt"');
    await migration.up(runner);
    await createJob();
    await migration.down(runner);
    expect(await runner.query(`SELECT table_name FROM information_schema.tables
      WHERE table_schema=$1 AND table_name LIKE 'automation_repair_%'`, [schema])).toEqual([]);
    expect(await runner.query('SELECT * FROM test_runs')).toEqual([{ id: 1, title: 'Existing run' }]);
    expect(await runner.query(`SELECT column_name FROM information_schema.columns WHERE table_schema=$1
      AND table_name='test_run_executions' AND column_name='repairReportsReadyAt'`, [schema])).toEqual([]);
    expect(await runner.query('SELECT * FROM test_run_ingests ORDER BY "createdAt"')).toEqual(ingests);
    expect(await runner.query('SELECT COUNT(*)::integer AS count FROM test_run_executions')).toEqual([{ count: 4 }]);
    await migration.up(runner);
    expect(await createJob()).toMatchObject({ publicationStatus: 'off' });
  });

  it('recognizes the retained identity in experimental local migration history', async () => {
    await runner.query('CREATE TABLE migrations (id SERIAL PRIMARY KEY, timestamp bigint NOT NULL, name varchar NOT NULL)');
    const executor = new MigrationExecutor(source, runner);
    expect((await executor.getPendingMigrations()).map((entry) => entry.name)).toEqual([migration.name]);
    // The supported existing-local case completed the entire unpublished sequence.
    // A partially applied experimental database needs reconciliation before deployment.
    const history = [migration.name, 'ConfigureAutomationRepairs1791800000000',
      'UseWorkflowRepairRepositories1791810000000', 'OptInRepairPerTestRun1791820000000',
      'RemoveProjectRepairPause1791830000000', 'RecordAutomationRepairAttempts1791840000000',
      'DeduplicateRepairJobs1791850000000', 'TriageAutomationRepairs1791860000000',
      'ScheduleAndRecoverAutomationRepairs1791870000000', 'UsePlatformRepairPublishing1791880000000',
      'ReserveRepairCasesPerBuild1791890000000', 'OneRepairInvestigationPerBuild1791900000000',
      'RetainHistoricalBuildCoverage1791910000000', 'RequireManualRepairPublication1791920000000'];
    await runner.query(`INSERT INTO migrations (timestamp,name)
      SELECT right(name,13)::bigint, name FROM unnest($1::text[]) AS names(name)`, [history]);
    expect(await executor.getPendingMigrations()).toEqual([]);
    expect(await runner.query('SELECT COUNT(*)::integer AS count FROM migrations')).toEqual([{ count: history.length }]);
  });
});
