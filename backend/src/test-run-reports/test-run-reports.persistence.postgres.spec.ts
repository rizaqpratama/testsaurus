import { randomUUID } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import { DataSource, type QueryRunner } from 'typeorm';
import type { ReportScenarioDetail } from '@testsaurus/shared';
import { CreateNativeAllureReports1793300000000 } from '../database/migrations/1793300000000-CreateNativeAllureReports';
import { TestRunReportsService } from './test-run-reports.service';
import { TestRunReportsWorker } from './test-run-reports.worker';

const reportTestDatabaseUrl = process.env.REPORT_TEST_DATABASE_URL?.trim();
const reportPostgresEnabled = process.env.REPORT_POSTGRES_TEST === '1' || Boolean(reportTestDatabaseUrl);
const describePostgres = reportPostgresEnabled ? describe : describe.skip;

// Loading the local backend environment is opt-in as well; the ordinary unit
// test command must never connect to the developer database implicitly.
if (reportPostgresEnabled && !reportTestDatabaseUrl) {
  loadEnv({ path: resolve(__dirname, '../../.env'), override: false, quiet: true });
}

const config = {
  host: process.env.DB_HOST ?? 'localhost',
  port: Number.parseInt(process.env.DB_PORT ?? '5432', 10),
  username: process.env.DB_USERNAME ?? 'testsaurus_dev',
  password: process.env.DB_PASSWORD ?? 'testsaurus_dev',
  database: process.env.DB_NAME ?? 'testsaurus',
};
const importDiagnostic = 'Imported generated Allure report: original result UUIDs, parameter display modes and fixture relationships may be unavailable.';

describePostgres('native Allure persistence (isolated PostgreSQL schema)', () => {
  let admin: DataSource;
  let db: DataSource;
  let runner: QueryRunner;
  let schema: string;
  let worker: TestRunReportsWorker;
  let service: TestRunReportsService;
  let storage: { upload: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };

  const runId = 142;
  const executionId = 322;
  const attemptId = 'f6866d14-9f73-4e2d-9a68-8a66b055ae3e';
  const sourceId = 'f52ff1d2-16a4-4f8a-8bd2-d574d13beea1';
  const previousGenerationId = 'f846b79e-409e-489f-b07d-451850a33cb3';
  const firstGenerationId = '3e6255b8-4bc8-45c0-8ec7-009ac795db89';
  const secondGenerationId = '914415a6-a067-4b93-a066-7ca522226092';
  const attachmentId = 'allure-asset-4f6e8d3d';
  const scenarioId = 'allure-scenario-4ed0d5e8';
  const retryId = 'allure-scenario-attempt-901c1b26';

  beforeAll(async () => {
    schema = 'ts_report_it_' + randomUUID().replace(/-/g, '');
    const connection = reportTestDatabaseUrl ? { url: reportTestDatabaseUrl } : config;
    admin = new DataSource({ type: 'postgres', ...connection, synchronize: false, migrationsRun: false, entities: [], extra: { max: 1 } });
    await admin.initialize();
    await admin.query(`CREATE SCHEMA "${schema}"`);

    db = new DataSource({ type: 'postgres', ...connection, synchronize: false, migrationsRun: false, entities: [], extra: { max: 1 } });
    await db.initialize();
    await db.query(`SET search_path TO "${schema}"`);
    await db.query(`CREATE TABLE test_runs (
      id integer PRIMARY KEY, "projectId" integer NOT NULL, name text NOT NULL,
      "currentExecutionId" integer NULL
    )`);
    await db.query(`CREATE TABLE test_run_executions (
      id integer PRIMARY KEY, "testRunId" integer NOT NULL REFERENCES test_runs(id) ON DELETE CASCADE,
      "executionIndex" integer NOT NULL,
      "githubRunId" text NULL, "workflowName" text NULL,
      branch text NULL, commit text NULL, "githubWorkflowUrl" text NULL,
      "startedAt" timestamp NULL, "finishedAt" timestamp NULL
    )`);
    await db.query('CREATE TABLE test_run_ingests (id integer PRIMARY KEY)');
    runner = db.createQueryRunner();
    await runner.connect();
    await new CreateNativeAllureReports1793300000000().up(runner);
    await runner.release();

    storage = { upload: vi.fn(), delete: vi.fn() };
    worker = new TestRunReportsWorker(db, storage as any);
    service = new TestRunReportsService(db, storage as any);
  }, 30_000);

  afterAll(async () => {
    if (runner?.isReleased === false) await runner.release();
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      try { await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
      finally { await admin.destroy(); }
    }
  });

  beforeEach(async () => {
    await db.query(`TRUNCATE test_run_report_cleanup_tasks, test_run_report_attachments,
      test_run_report_scenarios, test_run_report_states, test_run_report_generations,
      test_run_report_sources, test_run_report_objects, test_run_executions,
      test_run_ingests, test_runs CASCADE`);
    await db.query('INSERT INTO test_runs (id, "projectId", name, "currentExecutionId") VALUES ($1, 9, $2, $3)', [runId, 'Nightly frozen title', executionId]);
    await db.query(`INSERT INTO test_run_executions
      (id, "testRunId", "executionIndex", "reportAttemptId", "reportGithubAttempt", "githubRunId",
       "workflowName", branch, commit, "githubWorkflowUrl", "startedAt", "finishedAt")
      VALUES ($1, $2, 4, $3, 2, '39196888994', 'Frozen workflow', 'frozen-branch', 'deadbeef',
        'https://github.test/actions/39196888994', '2026-10-23T01:00:00Z', '2026-10-23T01:05:00Z')`, [executionId, runId, attemptId]);
    await db.query(`INSERT INTO test_run_report_sources
      (id, "testRunId", "testRunExecutionId", "attemptId", digest, "storageKey", "hasAllure",
       "entryInventory", "executionSnapshot", "mappingItems")
      VALUES ($1, $2, $3, $4, $5, $6, true, '[]'::jsonb, $7::jsonb, '[]'::jsonb)`, [
      sourceId, runId, executionId, attemptId, 'a'.repeat(64), 'native-allure/sources/sample.zip',
      JSON.stringify({ runName: 'Snapshot run name', build: 4, workflowName: 'Frozen workflow', branch: 'frozen-branch', commit: 'deadbeef', githubWorkflowUrl: 'https://github.test/actions/39196888994', startedAt: '2026-10-23T01:00:00.000Z', finishedAt: '2026-10-23T01:05:00.000Z' }),
    ]);
    await db.query(`INSERT INTO test_run_report_generations
      (id, "sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
      VALUES ($1, $2, $3, $4, $5, 1, 'ready'), ($6, $2, $3, $4, $5, 1, 'queued')`, [
      previousGenerationId, sourceId, runId, executionId, attemptId, firstGenerationId,
    ]);
    await db.query(`INSERT INTO test_run_report_states
      ("testRunExecutionId", "attemptId", "sourceId", "currentGenerationId", "pendingGenerationId", status)
      VALUES ($1, $2, $3, $4, $5, 'queued')`, [executionId, attemptId, sourceId, previousGenerationId, firstGenerationId]);
    await db.query(`INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state)
      VALUES ('native-allure/assets/first/attachment', $1, 'attachment', 'staging')`, ['b'.repeat(64)]);
    await db.query(`INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state)
      VALUES ('native-allure/sources/sample.zip', $1, 'source', 'owned'),
             ('native-allure/assets/old/attachment', $2, 'attachment', 'owned')`, ['d'.repeat(64), 'e'.repeat(64)]);
    await db.query(`INSERT INTO test_run_report_attachments
      (id, "generationId", "sourcePath", "mimeType", size, "storageKey")
      VALUES ('old-stable-attachment', $1, 'legacy/image.png', 'image/png', 4, 'native-allure/assets/old/attachment')`, [previousGenerationId]);
  });

  it('claims, publishes and regenerates in PostgreSQL while preserving parser identities and provenance', async () => {
    const scenario: ReportScenarioDetail = {
      id: scenarioId, name: 'Checkout succeeds', fullName: 'Checkout > succeeds', uuid: 'original-result-uuid',
      historyId: 'history-1', bundle: 'bundle-a', status: 'passed', durationMs: 28, start: 100, stop: 128,
      suite: ['Checkout'], tags: ['smoke'], parameters: [], mapping: 'unmatched', testCaseId: null,
      tcRefId: null, attemptCount: 2, flaky: true, muted: false, description: null, labels: [], links: [],
      message: null, trace: null, steps: [], fixtures: [],
      attachments: [{ id: attachmentId, name: 'screen.png', mimeType: 'image/png', size: 4, available: true }],
      attempts: [{
        id: retryId, name: 'Checkout succeeds', fullName: 'Checkout > succeeds', uuid: 'retry-result-uuid',
        historyId: 'history-1', bundle: 'bundle-a', status: 'failed', durationMs: 9, start: 100, stop: 109,
        suite: ['Checkout'], tags: ['smoke'], parameters: [], mapping: 'unmatched', testCaseId: null,
        tcRefId: null, attemptCount: 1, flaky: false, muted: false,
      }],
      diagnostics: [],
    };
    const attachment = {
      id: attachmentId, sourcePath: 'data/screen.png', mimeType: 'image/png', buffer: Buffer.from([1, 2, 3, 4]),
      storageKey: 'native-allure/assets/first/attachment',
    };

    const firstJob = await (worker as any).claimGeneration();
    expect(firstJob).toMatchObject({ id: firstGenerationId, sourceId, testRunId: runId, testRunExecutionId: executionId, attemptId });
    expect(await (worker as any).heartbeat(firstJob)).toBe(true);
    expect(await (worker as any).heartbeat({ ...firstJob, leaseToken: previousGenerationId })).toBe(false);
    await (worker as any).publish(firstJob, [scenario], [attachment], [importDiagnostic], () => false);

    const firstRows = await db.query(`SELECT id, detail FROM test_run_report_scenarios WHERE "generationId" = $1`, [firstGenerationId]);
    expect(firstRows[0].id).toBe(scenarioId);
    expect(firstRows[0].detail.id).toBe(scenarioId);
    expect(firstRows[0].detail.attempts[0].id).toBe(retryId);
    expect((await db.query('SELECT diagnostics, status FROM test_run_report_generations WHERE id = $1', [firstGenerationId]))[0])
      .toMatchObject({ status: 'ready', diagnostics: [importDiagnostic] });
    expect((await db.query('SELECT "storageKey" FROM test_run_report_attachments WHERE "generationId" = $1', [firstGenerationId]))[0].storageKey)
      .toBe(attachment.storageKey);

    await db.query(`INSERT INTO test_run_report_generations
      (id, "sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
      VALUES ($1, $2, $3, $4, $5, 1, 'queued')`, [secondGenerationId, sourceId, runId, executionId, attemptId]);
    await db.query(`UPDATE test_run_report_states SET "pendingGenerationId" = $2, status = 'queued'
      WHERE "testRunExecutionId" = $1`, [executionId, secondGenerationId]);
    const pendingOverview = await service.getOverview(9, runId, 4);
    expect(pendingOverview).toMatchObject({
      status: 'queued', generation: secondGenerationId, previousGeneration: firstGenerationId,
      summary: { total: 0, attempts: 0, byOutcome: { passed: 0, failed: 0 } },
    });
    const secondObjectKey = 'native-allure/assets/second/attachment';
    await db.query(`INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state)
      VALUES ($1, $2, 'attachment', 'staging')`, [secondObjectKey, 'c'.repeat(64)]);
    const secondJob = await (worker as any).claimGeneration();
    await (worker as any).publish(secondJob, [scenario], [{ ...attachment, storageKey: secondObjectKey }], [importDiagnostic], () => false);

    const secondRows = await db.query(`SELECT id, detail FROM test_run_report_scenarios WHERE "generationId" = $1`, [secondGenerationId]);
    expect(secondRows[0].id).toBe(firstRows[0].id);
    expect(secondRows[0].detail.attempts[0].id).toBe(firstRows[0].detail.attempts[0].id);
    const state = (await db.query(`SELECT "currentGenerationId"::text AS current, "previousGenerationId"::text AS previous,
      "pendingGenerationId" FROM test_run_report_states WHERE "testRunExecutionId" = $1`, [executionId]))[0];
    expect(state).toEqual({ current: secondGenerationId, previous: firstGenerationId, pendingGenerationId: null });
    expect((await db.query('SELECT state FROM test_run_report_objects WHERE "storageKey" = $1', [secondObjectKey]))[0].state).toBe('owned');

    await db.query('UPDATE test_run_executions SET branch = $1 WHERE id = $2', ['changed-after-ingest', executionId]);
    const overview = await service.getOverview(9, runId, 4);
    expect(overview).toMatchObject({
      status: 'ready', generation: secondGenerationId, previousGeneration: firstGenerationId,
      runName: 'Snapshot run name', branch: 'frozen-branch', sourceRevision: 'a'.repeat(64),
      summary: { total: 1, attempts: 2, byOutcome: { passed: 1, failed: 0 } },
      diagnostics: [importDiagnostic],
    });
  });

  it('recovers an expired lease after worker restart and prevents the prior worker from publishing', async () => {
    const originalWorker = await (worker as any).claimGeneration();
    expect(originalWorker).toMatchObject({ id: firstGenerationId, attemptCount: 1 });
    await db.query(
      `UPDATE test_run_report_generations SET "leaseExpiresAt" = now() - interval '1 second'
       WHERE id = $1 AND "leaseToken" = $2::uuid`,
      [originalWorker.id, originalWorker.leaseToken],
    );

    // A new worker instance models a process restart. It must reclaim the
    // abandoned row with a fresh fencing token and increment its attempt.
    const restartedWorker = new TestRunReportsWorker(db, storage as any);
    const recovered = await (restartedWorker as any).claimGeneration();
    expect(recovered).toMatchObject({ id: firstGenerationId, attemptCount: 2 });
    expect(recovered.leaseToken).not.toBe(originalWorker.leaseToken);
    expect(await (worker as any).heartbeat(originalWorker)).toBe(false);
    expect(await (restartedWorker as any).heartbeat(recovered)).toBe(true);

    await expect((worker as any).publish(originalWorker, [], [], [], () => false))
      .rejects.toThrow('Worker lease was lost before report publication.');
    const row = (await db.query(
      `SELECT status, "leaseToken"::text AS "leaseToken" FROM test_run_report_generations WHERE id = $1`,
      [firstGenerationId],
    ))[0];
    expect(row).toEqual({ status: 'processing', leaseToken: recovered.leaseToken });
  });

  it('supersedes queued work on a newer attempt and does not load the old source', async () => {
    const oldJob = await (worker as any).claimGeneration();
    expect(oldJob.id).toBe(firstGenerationId);
    const newerAttemptId = randomUUID();
    await db.query(`UPDATE test_run_executions
      SET "reportAttemptId" = $1::uuid, branch = 'rerun-branch',
          "startedAt" = '2026-10-23T02:00:00Z', "finishedAt" = NULL,
          "githubWorkflowUrl" = 'javascript:alert(1)'
      WHERE id = $2`, [newerAttemptId, executionId]);

    await service.beginAttempt(executionId, newerAttemptId);
    await (worker as any).processGeneration(oldJob);

    const state = (await db.query(
      `SELECT "attemptId"::text AS "attemptId", "sourceId", "currentGenerationId", "previousGenerationId",
              "pendingGenerationId", status, reason
       FROM test_run_report_states WHERE "testRunExecutionId" = $1`,
      [executionId],
    ))[0];
    expect(state).toEqual({
      attemptId: newerAttemptId, sourceId: null, currentGenerationId: null,
      previousGenerationId, pendingGenerationId: null, status: 'unavailable', reason: 'awaiting_evidence',
    });
    const staleGeneration = (await db.query(
      `SELECT status, "leaseToken" FROM test_run_report_generations WHERE id = $1`,
      [firstGenerationId],
    ))[0];
    expect(staleGeneration).toEqual({ status: 'superseded', leaseToken: null });
    expect(storage.upload).not.toHaveBeenCalled();

    const overview = await service.getOverview(9, runId, 4);
    expect(overview).toMatchObject({
      status: 'unavailable', reason: 'awaiting_evidence', previousGeneration: previousGenerationId,
      runName: 'Nightly frozen title', branch: 'rerun-branch',
      startedAt: new Date('2026-10-23T02:00:00').toISOString(), finishedAt: null,
      sourceRevision: null, githubWorkflowUrl: null,
    });
  });

  it('rejects report reads and regeneration when the run belongs to another project', async () => {
    const mismatch = 'Test run build was not found in this project.';

    await expect(service.getOverview(10, runId, 4)).rejects.toThrow(mismatch);
    await expect(service.getScenarioPage(10, runId, { build: 4, generation: previousGenerationId }))
      .rejects.toThrow(mismatch);
    await expect(service.getScenarioDetail(10, runId, 4, previousGenerationId, scenarioId))
      .rejects.toThrow(mismatch);
    await expect(service.getAttachment(10, runId, 4, previousGenerationId, attachmentId))
      .rejects.toThrow(mismatch);
    await expect(service.regenerate(10, runId, { build: 4 })).rejects.toThrow(mismatch);
  });

  it('rejects binding a retained source to a superseded execution attempt', async () => {
    const wrongAttempt = randomUUID();
    const digest = 'c'.repeat(64);

    await expect(service.acceptSource(
      executionId,
      wrongAttempt,
      { key: 'native-allure/sources/sha256/' + digest + '.zip', digest, hasAllure: true },
    )).rejects.toThrow('Allure source belongs to a superseded execution attempt.');

    expect(await db.query('SELECT id FROM test_run_report_sources WHERE "testRunId" = $1', [runId]))
      .toHaveLength(1);
  });

  it('keeps cleanup tasks durable across run cascades and deletes objects after commit', async () => {
    await db.transaction(async (manager) => {
      await service.deleteRunReports(runId, manager);
      await manager.query('DELETE FROM test_runs WHERE id = $1', [runId]);
    });

    const tasks = await db.query('SELECT "storageKey" FROM test_run_report_cleanup_tasks ORDER BY "storageKey"');
    expect(tasks.map((row: { storageKey: string }) => row.storageKey)).toEqual([
      'native-allure/assets/old/attachment',
      'native-allure/sources/sample.zip',
    ]);
    expect(await db.query('SELECT id FROM test_run_report_sources')).toEqual([]);
    expect(await db.query('SELECT id FROM test_run_report_generations')).toEqual([]);

    await (worker as any).processOneCleanup();
    await (worker as any).processOneCleanup();

    expect(storage.delete).toHaveBeenCalledTimes(2);
    expect(await db.query('SELECT id FROM test_run_report_cleanup_tasks')).toEqual([]);
    expect(await db.query('SELECT "storageKey" FROM test_run_report_objects')).toHaveLength(1);
    expect((await db.query('SELECT "storageKey" FROM test_run_report_objects'))[0].storageKey)
      .toBe('native-allure/assets/first/attachment');
  });

  it('retries publication when cleanup claims a slow generation attachment', async () => {
    const job = await (worker as any).claimGeneration();
    const asset = { id: 'slow-asset', sourcePath: 'evidence.txt', mimeType: 'text/plain', buffer: Buffer.from('slow upload') };
    await (worker as any).persistAssetObjects(job, [asset], () => false);
    const storageKey = (asset as any).storageKey;
    await db.query(`UPDATE test_run_report_objects SET "updatedAt" = now() - interval '2 hours' WHERE "storageKey" = $1`, [storageKey]);
    await (worker as any).sweepStagedOrphans();
    await expect((worker as any).publish(job, [], [asset], [], () => false)).rejects.toThrow(/cleanup raced publication/);
    expect((await db.query('SELECT status FROM test_run_report_generations WHERE id = $1', [job.id]))[0].status).toBe('processing');
    await (worker as any).processOneCleanup();
    expect(storage.delete).toHaveBeenCalledWith(storageKey);
    await (worker as any).persistAssetObjects(job, [asset], () => false);
    await (worker as any).publish(job, [], [asset], [], () => false);
    expect((await db.query('SELECT status FROM test_run_report_generations WHERE id = $1', [job.id]))[0].status).toBe('ready');
    expect(storage.upload).toHaveBeenCalledTimes(2);
  });

  it('sweeps owned objects orphaned by an older direct project restore', async () => {
    await db.query(`INSERT INTO test_run_report_objects ("storageKey", digest, "objectType", state, "updatedAt")
      VALUES ('native-allure/assets/orphan', $1, 'attachment', 'owned', now() - interval '2 hours')`, ['f'.repeat(64)]);
    await (worker as any).sweepStagedOrphans();
    await (worker as any).processOneCleanup();
    expect(storage.delete).toHaveBeenCalledWith('native-allure/assets/orphan');
    expect(await db.query(`SELECT "storageKey" FROM test_run_report_objects WHERE "storageKey" = 'native-allure/assets/orphan'`)).toEqual([]);
    expect(await db.query('SELECT id FROM test_run_report_sources')).toHaveLength(1);
  });

  it('preserves shared source and attachment objects still referenced by another run', async () => {
    const otherRunId = 143;
    const otherExecutionId = 323;
    const otherAttemptId = randomUUID();
    const otherSourceId = randomUUID();
    const otherGenerationId = randomUUID();
    storage.delete.mockClear();

    await db.query('INSERT INTO test_runs (id, "projectId", name) VALUES ($1, 10, $2)', [otherRunId, 'Shared report']);
    await db.query(`INSERT INTO test_run_executions (id, "testRunId", "executionIndex", "reportAttemptId")
      VALUES ($1, $2, 1, $3::uuid)`, [otherExecutionId, otherRunId, otherAttemptId]);
    await db.query(`INSERT INTO test_run_report_sources
      (id, "testRunId", "testRunExecutionId", "attemptId", digest, "storageKey", "hasAllure")
      VALUES ($1, $2, $3, $4::uuid, $5, 'native-allure/sources/sample.zip', true)`, [
      otherSourceId, otherRunId, otherExecutionId, otherAttemptId, 'f'.repeat(64),
    ]);
    await db.query(`INSERT INTO test_run_report_generations
      (id, "sourceId", "testRunId", "testRunExecutionId", "attemptId", "parserVersion", status)
      VALUES ($1, $2, $3, $4, $5::uuid, 1, 'ready')`, [
      otherGenerationId, otherSourceId, otherRunId, otherExecutionId, otherAttemptId,
    ]);
    await db.query(`INSERT INTO test_run_report_states
      ("testRunExecutionId", "attemptId", "sourceId", "currentGenerationId", status)
      VALUES ($1, $2::uuid, $3, $4, 'ready')`, [otherExecutionId, otherAttemptId, otherSourceId, otherGenerationId]);
    await db.query(`INSERT INTO test_run_report_attachments
      (id, "generationId", "sourcePath", "mimeType", size, "storageKey")
      VALUES ('shared-asset-other-run', $1, 'legacy/image.png', 'image/png', 4, 'native-allure/assets/old/attachment')`, [otherGenerationId]);

    await db.transaction(async (manager) => {
      await service.deleteRunReports(runId, manager);
      await manager.query('DELETE FROM test_runs WHERE id = $1', [runId]);
    });
    await (worker as any).processOneCleanup();
    await (worker as any).processOneCleanup();

    expect(storage.delete).not.toHaveBeenCalled();
    expect(await db.query('SELECT id FROM test_run_report_cleanup_tasks')).toEqual([]);
    expect((await db.query(`SELECT state FROM test_run_report_objects
      WHERE "storageKey" IN ('native-allure/sources/sample.zip', 'native-allure/assets/old/attachment')
      ORDER BY "storageKey"`)))
      .toEqual([{ state: 'owned' }, { state: 'owned' }]);
    expect(await db.query('SELECT id FROM test_run_report_sources WHERE "testRunId" = $1', [otherRunId]))
      .toHaveLength(1);
    expect(await db.query('SELECT id FROM test_run_report_attachments WHERE "generationId" = $1', [otherGenerationId]))
      .toHaveLength(1);
  });
});
