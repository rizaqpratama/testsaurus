import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import JSZip = require('jszip');
import { DataSource, getMetadataArgsStorage } from 'typeorm';
import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../database/database.config';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { TestRunArtifact } from '../test-runs/test-run-artifact.entity';
import { TestRunSnapshot } from '../test-runs/test-run-snapshot.entity';
import { TestRunIngest } from '../test-runs/test-run-ingest.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunAutomationConfig } from '../test-runs/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../test-runs/test-run-configured-test-case.entity';
import { TestRunsService } from '../test-runs/test-runs.service';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { Project } from '../projects/project.entity';
import { TestRunReportsService } from './test-run-reports.service';
import { TestRunReportsWorker } from './test-run-reports.worker';
import { CreateNativeAllureReports1791800000000 as LegacyReports } from './fixtures/legacy-native-allure-migration';

const databaseUrl = process.env.REPORT_TEST_DATABASE_URL?.trim();
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('native report ingestion on the complete migrated schema', () => {
  let admin: DataSource;
  let db: DataSource;
  let schema: string;
  let service: TestRunsService;
  let reports: TestRunReportsService;
  let worker: TestRunReportsWorker;
  let project: Project;
  let run: TestRun;
  let execution: TestRunExecution;
  const bytes = new Map<string, Buffer>();
  const qaBytes = new Map<string, Buffer>();
  const storage = {
    upload: vi.fn(async (buffer: Buffer, key: string) => { bytes.set(key, buffer); }),
    delete: vi.fn(async (key: string) => { bytes.delete(key); }),
    getObjectStream: vi.fn(async (key: string) => {
      if (!bytes.has(key)) throw new Error('Missing stored evidence');
      return { body: Readable.from([bytes.get(key)!]) };
    }),
  };
  const github = {
    getWorkflowRun: vi.fn(async () => ({ status: 'completed', conclusion: 'failure', run_attempt: 1 })),
    rerunFailedJobs: vi.fn(async () => undefined),
  };

  function connection(targetSchema: string, migrations = DATABASE_MIGRATIONS) {
    return new DataSource({
      type: 'postgres', url: databaseUrl, schema: targetSchema,
      entities: DATABASE_ENTITIES, migrations, synchronize: false,
      extra: { max: 5, options: `-c search_path=${targetSchema},public,${schema ?? targetSchema}` },
    });
  }

  beforeAll(async () => {
    // Vitest's isolated TS transform cannot resolve imported string-union
    // aliases when emitting decorator metadata. Production tsc emits String.
    for (const column of getMetadataArgsStorage().columns) {
      if ((column.options.type as unknown) === Object) column.options.type = String;
    }
    admin = new DataSource({ type: 'postgres', url: databaseUrl });
    await admin.initialize();
    schema = 'ts_report_ingest_' + randomUUID().replace(/-/g, '');
    await admin.query(`CREATE SCHEMA "${schema}"`);
    db = connection(schema);
    await db.initialize();
    await db.runMigrations();
  }, 30_000);

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (admin?.isInitialized) {
      try { await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
      finally { await admin.destroy(); }
    }
  });

  beforeEach(async () => {
    bytes.clear(); qaBytes.clear(); vi.clearAllMocks();
    await db.query('TRUNCATE test_runs, test_run_ingests, test_run_executions, test_run_items, test_cases, projects RESTART IDENTITY CASCADE');
    await db.query('TRUNCATE test_run_report_objects, test_run_report_cleanup_tasks');
    project = await db.getRepository(Project).save({ name: 'Native reports', slug: 'native-reports' });
    run = await db.getRepository(TestRun).save({ name: 'CI build', projectId: project.id, executionMode: 'automated' });
    execution = await db.getRepository(TestRunExecution).save({
      testRunId: run.id, executionIndex: 3, status: 'pending', githubRunId: '184',
      branch: 'frozen', commit: 'deadbeef', jobPlanYaml: 'frozen plan',
    });
    await db.getRepository(TestRun).update(run.id, { currentExecutionId: execution.id });
    for (const [refId, title] of [['CASE-1', 'Checkout'], ['CASE-2', 'Login']]) {
      const testCase = await db.getRepository(TestCase).save({ projectId: project.id, refId, title });
      await db.getRepository(TestRunItem).save({
        testRunId: run.id, testRunExecutionId: execution.id, testCaseId: testCase.id,
        tcRefId: refId, snapshotTitle: title,
      });
    }
    reports = new TestRunReportsService(db, storage as any);
    worker = new TestRunReportsWorker(db, storage as any);
    service = new TestRunsService(
      db.getRepository(TestRun), db.getRepository(TestRunItem), db.getRepository(TestRunArtifact),
      db.getRepository(TestRunSnapshot), db.getRepository(TestRunIngest), db.getRepository(TestRunExecution),
      db.getRepository(TestRunAutomationConfig), db.getRepository(TestRunConfiguredTestCase),
      db.getRepository(TestCase), db.getRepository(TestSuite), db.getRepository(TestSuiteWorkflow),
      db.getRepository(Project), storage as any, github as any, db, undefined, undefined, undefined,
      { getObjectBuffer: async (key: string) => ({ buffer: qaBytes.get(key)! }) } as any,
      undefined, reports,
    );
    vi.spyOn(service as any, 'publishGithubCheck').mockResolvedValue(undefined);
  });

  async function archive(failed = false) {
    const zip = new JSZip();
    const date = new Date('2026-10-28T00:00:00Z');
    zip.file('reports/junit.xml', `<testsuite><testcase name="Checkout" tcRefId="CASE-1">${failed ? '<failure>checkout failed</failure>' : ''}</testcase><testcase name="Login" tcRefId="CASE-2"/></testsuite>`, { date });
    for (const [ref, name] of [['CASE-1', 'Checkout'], ['CASE-2', 'Login']]) {
      zip.file(`allure/${ref}-result.json`, JSON.stringify({
        uuid: ref, historyId: ref, name, status: failed && ref === 'CASE-1' ? 'failed' : 'passed',
        start: 100, stop: 200, labels: [{ name: 'testsaurus.ref', value: ref }],
        attachments: [{ name: 'Evidence', source: 'evidence.txt', type: 'text/plain' }],
      }), { date });
    }
    zip.file('allure/evidence.txt', 'execution evidence', { date });
    return zip.generateAsync({ type: 'nodebuffer' });
  }

  async function ingest(buffer: Buffer, attempt: number, transport = 'multipart', key = `delivery-${attempt}`, header?: string) {
    const dto = {
      runId: run.id, executionId: execution.id, githubRunId: '184', githubRunAttempt: attempt,
      idempotencyKey: key, sourceDigest: createHash('sha256').update(buffer).digest('hex'),
    };
    if (transport === 'storage-key') {
      const storageKey = `plan/184/attempt-${attempt}/reports.zip`;
      qaBytes.set(storageKey, buffer);
      return service.ingestGithubQaArtifact({ ...dto, qaReportsArtifact: storageKey }, header);
    }
    return service.ingestGithubJunitFile(dto, {
      buffer, originalname: 'reports.zip', mimetype: 'application/zip',
    } as Express.Multer.File, header);
  }

  async function publishQueued() {
    const job = await (worker as any).claimGeneration();
    expect(job).toBeTruthy();
    await (worker as any).processGeneration(job);
    return job;
  }

  it.each(['multipart', 'storage-key'])('retains, queues, publishes and replays %s ZIPs with authorized assets', async (transport) => {
    const buffer = await archive();
    await ingest(buffer, 1, transport);
    expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('queued');
    await publishQueued();
    const overview = await reports.getOverview(project.id, run.id, 3);
    expect(overview).toMatchObject({ status: 'ready', build: 3, summary: { total: 2, attempts: 2, durationMs: 100, scenarioDurationMs: 200 } });
    const scenarios = await reports.getScenarioPage(project.id, run.id, { build: 3, generation: overview.generation! });
    expect(scenarios.items.every((item) => item.mapping === 'matched')).toBe(true);
    const detail = await reports.getScenarioDetail(project.id, run.id, 3, overview.generation!, scenarios.items[0].id);
    const attachment = detail.attachments[0];
    expect((await reports.getAttachment(project.id, run.id, 3, overview.generation!, attachment.id)).buffer.toString()).toBe('execution evidence');
    await expect(reports.getAttachment(project.id + 1, run.id, 3, overview.generation!, attachment.id)).rejects.toThrow();
    await ingest(buffer, 1, transport, 'duplicate-new-key');
    expect(await db.getRepository(TestRunIngest).count()).toBe(1);
    expect(await db.query('SELECT id FROM test_run_report_generations')).toHaveLength(1);
    expect((await db.getRepository(TestRunExecution).findOneByOrFail({ id: execution.id })).acceptedIngestId).toBeTruthy();
  });

  it('invalidates on native retry, preserves cumulative Results, rejects stale delivery and publishes the newer source', async () => {
    await ingest(await archive(true), 1);
    const oldJob = await publishQueued();
    const plan = execution.jobPlanYaml;
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    await service.rerunGithubBuild(run.id);
    expect(github.rerunFailedJobs).toHaveBeenCalledWith('owner', 'repo', 'fake', '184');
    const pending = await reports.getOverview(project.id, run.id, 3);
    expect(pending).toMatchObject({ status: 'unavailable', reason: 'awaiting_evidence', previousGeneration: oldJob.id });
    const before = await db.getRepository(TestRunExecution).findOneByOrFail({ id: execution.id });
    expect(before).toMatchObject({ githubRunId: '184', reportGithubAttempt: 2, jobPlanYaml: plan });
    await expect(ingest(await archive(true), 1, 'multipart', 'stale')).rejects.toThrow(/superseded/);
    await ingest(await archive(), 2);
    await publishQueued();
    expect((await reports.getOverview(project.id, run.id, 3)).summary.byOutcome.passed).toBe(2);
    expect(await db.getRepository(TestRunIngest).count()).toBe(2);
    expect((await db.getRepository(TestRunItem).find()).every((item) => item.executionStatus === 'passed')).toBe(true);
  });

  it('keeps a native attempt distinct when its cumulative ZIP bytes are identical', async () => {
    const buffer = await archive();
    await ingest(buffer, 1);
    await publishQueued();
    await ingest(buffer, 2);
    await publishQueued();
    expect(await db.query('SELECT id FROM test_run_report_sources')).toHaveLength(2);
    expect(await db.getRepository(TestRunIngest).count()).toBe(2);
    const sources = await db.query('SELECT "githubRunAttempt", "executionSnapshot" FROM test_run_report_sources ORDER BY "githubRunAttempt"');
    expect(sources.map((source) => source.executionSnapshot.githubAttempt)).toEqual([1, 2]);
  });

  it('fences a previously claimed worker as soon as native retry begins', async () => {
    await ingest(await archive(true), 1);
    const oldJob = await (worker as any).claimGeneration();
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    await service.rerunGithubBuild(run.id);
    await expect((worker as any).publish(oldJob, [], [], [], () => false)).rejects.toThrow(/lease was lost/);
    expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('unavailable');
    await ingest(await archive(), 2);
    await publishQueued();
    expect((await reports.getOverview(project.id, run.id, 3)).summary.total).toBe(2);
  });

  it('does not invalidate a fast retry callback that completes before the GitHub API returns', async () => {
    await ingest(await archive(true), 1);
    await publishQueued();
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    github.rerunFailedJobs.mockImplementationOnce(async () => { await ingest(await archive(), 2); });
    await service.rerunGithubBuild(run.id);
    expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('queued');
    await publishQueued();
    expect((await reports.getOverview(project.id, run.id, 3)).summary.byOutcome.passed).toBe(2);
  });

  it.each([false, true])('restores evidence after a rejected native rerun (previous report ready: %s)', async (ready) => {
    await ingest(await archive(true), 1);
    const priorJob = ready ? await publishQueued() : await (worker as any).claimGeneration();
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    github.rerunFailedJobs.mockImplementationOnce(async () => {
      // Invalidation must already be durable while the external request is in flight.
      expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('unavailable');
      throw new Error('GitHub rejected retry');
    });
    await expect(service.rerunGithubBuild(run.id)).rejects.toThrow('GitHub rejected retry');
    expect((await db.getRepository(TestRunExecution).findOneByOrFail({ id: execution.id })).status).toBe('failed');
    const restored = await reports.getOverview(project.id, run.id, 3);
    if (ready) {
      expect(restored).toMatchObject({ status: 'ready', generation: priorJob.id });
    } else {
      expect(restored.status).toBe('queued');
      expect(restored.generation).not.toBe(priorJob.id);
      await expect((worker as any).publish(priorJob, [], [], [], () => false)).rejects.toThrow(/lease was lost/);
      await publishQueued();
      expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('ready');
    }
  });

  it.each(['multipart', 'storage-key'])('rejects stale %s evidence before retaining new bytes', async (transport) => {
    await ingest(await archive(), 2);
    const writes = storage.upload.mock.calls.length;
    const stage = vi.spyOn(reports, 'stageSource');
    await expect(ingest(await archive(true), 1, transport, 'stale-new-bytes')).rejects.toThrow(/superseded/);
    expect(stage).not.toHaveBeenCalled();
    expect(storage.upload.mock.calls.length).toBe(writes);
  });

  it.each(['multipart', 'storage-key'])('requires an idempotency key before retaining %s evidence', async (transport) => {
    const stage = vi.spyOn(reports, 'stageSource');
    await expect(ingest(await archive(), 1, transport, '')).rejects.toThrow(/Idempotency key is required/);
    expect(stage).not.toHaveBeenCalled();
    expect(storage.upload).not.toHaveBeenCalled();
    expect(await db.query('SELECT id FROM test_run_report_sources')).toEqual([]);
  });

  it.each(['multipart', 'storage-key'])('accepts a header idempotency key with a blank %s payload key', async (transport) => {
    await ingest(await archive(), 1, transport, '  ', 'header-delivery');
    expect((await db.getRepository(TestRunIngest).find())[0].idempotencyKey).toBe('header-delivery');
    expect((await reports.getOverview(project.id, run.id, 3)).status).toBe('queued');
  });

  it('rejects a retry if a newer build becomes current during GitHub validation', async () => {
    await ingest(await archive(true), 1);
    const priorJob = await publishQueued();
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    let newer: TestRunExecution;
    github.getWorkflowRun.mockImplementationOnce(async () => {
      newer = await db.getRepository(TestRunExecution).save({
        testRunId: run.id, executionIndex: 4, status: 'pending', githubRunId: '185',
      });
      await db.getRepository(TestRun).update(run.id, { currentExecutionId: newer.id });
      return { status: 'completed', conclusion: 'failure', run_attempt: 1 };
    });
    await expect(service.rerunGithubBuild(run.id)).rejects.toThrow(/already advanced/);
    expect(github.rerunFailedJobs).not.toHaveBeenCalled();
    expect((await reports.getOverview(project.id, run.id, 3)).generation).toBe(priorJob.id);
    expect((await db.getRepository(TestRun).findOneByOrFail({ id: run.id })).currentExecutionId).toBe(newer.id);
    expect((await db.getRepository(TestRunExecution).findOneByOrFail({ id: newer.id })).status).toBe('pending');
  });

  it('reuses an abandoned reservation after cleanup fails a build whose GitHub retry never started', async () => {
    await ingest(await archive(true), 1);
    await publishQueued();
    await db.transaction(async (manager) => {
      await manager.update(TestRunExecution, execution.id, { reportGithubAttempt: 2, status: 'failed' });
      await reports.reserveGithubRetry(execution.id, execution.reportAttemptId, manager);
    });
    vi.spyOn(service as any, 'resolveGithubDispatchContext').mockResolvedValue({ repoOwner: 'owner', repoName: 'repo', githubToken: 'fake' });
    await service.rerunGithubBuild(run.id);
    expect(github.rerunFailedJobs).toHaveBeenCalledTimes(1);
    expect((await db.getRepository(TestRunExecution).findOneByOrFail({ id: execution.id })).reportGithubAttempt).toBe(2);
    await ingest(await archive(), 2);
    await publishQueued();
    expect((await reports.getOverview(project.id, run.id, 3)).summary.byOutcome.passed).toBe(2);
  });

  it('upgrades a database with the original feature migration without losing the report token', async () => {
    const legacySchema = 'ts_report_upgrade_' + randomUUID().replace(/-/g, '');
    await admin.query(`CREATE SCHEMA "${legacySchema}"`);
    let legacy: DataSource;
    try {
      const baseline = DATABASE_MIGRATIONS.filter((migration) => Number(migration.name.slice(-13)) <= 1791700000000);
      legacy = connection(legacySchema, baseline);
      await legacy.initialize();
      await legacy.runMigrations();
      const runner = legacy.createQueryRunner();
      try { await new LegacyReports().up(runner); } finally { await runner.release(); }
      await legacy.query(`INSERT INTO migrations (timestamp, name) VALUES (1791800000000, 'CreateNativeAllureReports1791800000000')`);
      const [legacyProject] = await legacy.query(`INSERT INTO projects (name, slug) VALUES ('Legacy', 'legacy') RETURNING id`);
      const [legacyRun] = await legacy.query(`INSERT INTO test_runs (name, "projectId") VALUES ('Legacy CI', $1) RETURNING id`, [legacyProject.id]);
      const reportToken = randomUUID();
      const [legacyExecution] = await legacy.query(`INSERT INTO test_run_executions ("testRunId", "executionIndex", "reportAttemptId", "reportGithubAttempt") VALUES ($1, 3, $2, 2) RETURNING id`, [legacyRun.id, reportToken]);
      const [retainedSource] = await legacy.query(`INSERT INTO test_run_report_sources
        ("testRunId", "testRunExecutionId", "attemptId", digest, "storageKey", "executionSnapshot")
        VALUES ($1, $2, $3, $4, 'legacy/source.zip', '{"githubAttempt":2}') RETURNING id`,
        [legacyRun.id, legacyExecution.id, reportToken, 'a'.repeat(64)]);
      await legacy.query(`INSERT INTO test_run_ingests ("idempotencyKey", "testRunId", "executionAttemptId") VALUES ('legacy', $1, $2)`, [legacyRun.id, randomUUID()]);
      const [{ executionAttemptId: token }] = await legacy.query('SELECT "executionAttemptId" FROM test_run_ingests');
      await legacy.destroy();
      legacy = connection(legacySchema);
      await legacy.initialize();
      await legacy.runMigrations();
      expect((await legacy.query('SELECT "reportAttemptId" FROM test_run_ingests'))[0].reportAttemptId).toBe(token);
      expect((await legacy.query('SELECT id, "githubRunAttempt" FROM test_run_report_sources'))[0]).toEqual({ id: retainedSource.id, githubRunAttempt: 2 });
      expect(await legacy.query(`SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'test_run_ingests' AND column_name = 'executionAttemptId'`, [legacySchema])).toEqual([]);
    } finally {
      if (legacy?.isInitialized) await legacy.destroy();
      await admin.query(`DROP SCHEMA "${legacySchema}" CASCADE`);
    }
  });
});
