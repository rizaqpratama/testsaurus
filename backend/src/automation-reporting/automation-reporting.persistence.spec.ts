import { DataSource, EntitySchema } from 'typeorm';
import { catalogReviewDependencies } from '../../test/fixtures/catalog-review.fixture';
import { ErrorRateMetric } from '../dashboards/metrics/error-rate.metric';
import { AddProjectAutomationFailureRateReporting1761100000000 } from '../database/migrations/1761100000000-AddProjectAutomationFailureRateReporting';
import { AddErrorRateBuildExclusions1793500000000 } from '../database/migrations/1793500000000-AddErrorRateBuildExclusions';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../test-execution/domain/test-run-item.entity';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { AutomationReportingReader } from './automation-reporting-reader.service';
import { AutomationReportingService } from './automation-reporting.service';
import { BuildExclusionsService } from './build-exclusions.service';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from '../test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings as Settings } from '../test-execution/domain/project-automation-reporting-settings.entity';
import { ProjectDashboardAutomationTestRun as Selection } from '../test-execution/domain/project-dashboard-automation-test-run.entity';

/** Disposable dashboard fixture database only; run persistence files sequentially. */
describe.skipIf(!process.env.DASHBOARD_TEST_POSTGRES)('Error Rate PostgreSQL calculation', () => {
  let db: DataSource;
  let service: AutomationReportingService;
  let reader: AutomationReportingReader;
  const now = new Date('2026-10-27T12:00:00Z');
  const id = { type: Number, primary: true };
  const number = { type: Number };
  const text = { type: String };

  beforeAll(async () => {
    db = new DataSource({
      type: 'postgres', host: '127.0.0.1', port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35439),
      username: 'postgres', password: 'dashboard_test', database: 'dashboard_test',
      entities: [
        new EntitySchema<TestRun>({ name: 'TestRun', target: TestRun, tableName: 'test_runs', columns: {
          id, projectId: number, name: text, executionMode: text,
        } }),
        new EntitySchema<TestRunExecution>({ name: 'TestRunExecution', target: TestRunExecution, tableName: 'test_run_executions', columns: {
          id, testRunId: number, executionIndex: number, status: text,
          finishedAt: { type: 'timestamp', nullable: true }, githubWorkflowUrl: { ...text, nullable: true },
        } }),
        new EntitySchema<TestRunItem>({ name: 'TestRunItem', target: TestRunItem, tableName: 'test_run_items', columns: {
          id: { ...id, generated: true }, testRunExecutionId: number, executionStatus: text,
        } }),
        new EntitySchema<Selection>({ name: 'Selection', target: Selection, tableName: 'project_dashboard_automation_test_runs', columns: {
          projectId: { ...number, primary: true }, testRunId: { ...number, primary: true }, createdAt: { type: 'timestamp', createDate: true },
        } }),
        new EntitySchema<Settings>({ name: 'Settings', target: Settings, tableName: 'project_automation_reporting_settings', columns: {
          projectId: { ...number, primary: true }, createdAt: { type: 'timestamp', createDate: true }, updatedAt: { type: 'timestamp', updateDate: true },
        } }),
        new EntitySchema<Snapshot>({ name: 'Snapshot', target: Snapshot, tableName: 'project_automation_failure_rate_snapshots', columns: {
          id: { ...id, generated: true }, projectId: number, selectedRunCount: number, contributingRunCount: number,
          executedCount: number, failedCount: number, errorCount: number,
          failureRate: { type: 'numeric', precision: 7, scale: 4, nullable: true }, calculatedAt: { type: 'timestamp', createDate: true },
        } }),
        new EntitySchema<Source>({ name: 'Source', target: Source, tableName: 'project_automation_failure_rate_snapshot_sources', columns: {
          id: { ...id, generated: true }, snapshotId: number, testRunId: number, testRunName: text,
          executionId: number, executionIndex: number, finishedAt: { type: 'timestamp' },
          executedCount: number, failedCount: number, errorCount: number,
          failureRate: { type: 'numeric', precision: 7, scale: 4 },
        } }),
      ],
    });
    await db.initialize();
    await db.query(`DROP TABLE IF EXISTS project_automation_failure_rate_snapshot_sources,
      project_automation_failure_rate_snapshots, project_automation_reporting_settings,
      project_dashboard_automation_test_runs, test_run_items, test_run_executions, test_runs, projects CASCADE`);
    await db.query('CREATE TABLE projects (id integer PRIMARY KEY)');
    await db.query('CREATE TABLE test_runs (id integer PRIMARY KEY, "projectId" integer, name varchar, "executionMode" varchar)');
    await db.query(`CREATE TABLE test_run_executions (id integer PRIMARY KEY, "testRunId" integer,
      "executionIndex" integer, status varchar, "finishedAt" timestamp, "githubWorkflowUrl" varchar)`);
    await db.query('CREATE TABLE test_run_items (id serial PRIMARY KEY, "testRunExecutionId" integer, "executionStatus" varchar)');
    await new AddProjectAutomationFailureRateReporting1761100000000().up(db.createQueryRunner());
    await db.query('DROP TABLE IF EXISTS automation_build_exclusions');
    await new AddErrorRateBuildExclusions1793500000000().up(db.createQueryRunner());
    service = new AutomationReportingService(db, db.getRepository(Selection), db.getRepository(Snapshot),
      db.getRepository(Source), db.getRepository(Settings), db.getRepository(TestRun),
      db.getRepository(TestRunExecution), db.getRepository(TestRunItem), {} as never, ...catalogReviewDependencies(db));
    reader = new AutomationReportingReader(db.getRepository(Snapshot), db.getRepository(Source),
      db.getRepository(Settings), db.getRepository(TestRun), db.getRepository(TestRunExecution), service);
  });

  beforeEach(async () => {
    vi.spyOn(Date, 'now').mockReturnValue(now.getTime());
    await db.query(`TRUNCATE automation_build_exclusions, projects, test_runs, test_run_executions, test_run_items,
      project_automation_failure_rate_snapshots RESTART IDENTITY CASCADE`);
    await db.query('INSERT INTO projects VALUES (1),(2)');
    await db.query(`INSERT INTO test_runs VALUES
      (146,1,'Regression API','automated'),(161,1,'Regression OPV2','automated'),(182,1,'Regression API 2','automated'),
      (200,1,'Unselected','automated'),(201,1,'Manual','manual'),(202,2,'Foreign','automated')`);
    await db.query(`INSERT INTO project_dashboard_automation_test_runs ("projectId","testRunId")
      VALUES (1,146),(1,161),(1,182),(1,201),(2,202)`);
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  async function execution(id: number, runId: number, status: string, counts: Record<string, number>, finishedAt: Date | null = now) {
    await db.query(`INSERT INTO test_run_executions (id,"testRunId","executionIndex",status,"finishedAt")
      VALUES ($1,$2,$1,$3,$4)`, [id, runId, status, finishedAt]);
    for (const [status, count] of Object.entries(counts)) {
      await db.query(`INSERT INTO test_run_items ("testRunExecutionId","executionStatus")
        SELECT $1,$2 FROM generate_series(1,$3::int)`, [id, status, count]);
    }
  }

  it('excludes numerator and denominator from project and run rates, restores builds, and preserves history', async () => {
    await execution(1, 146, 'completed', { passed: 70, failed: 20, error: 10 });
    await execution(2, 146, 'completed', { passed: 45, failed: 3, error: 2 });
    await execution(3, 161, 'completed', { passed: 5, failed: 4, error: 1 });
    const policy = new BuildExclusionsService(db, ...catalogReviewDependencies(db));
    const actor = { id: 7, name: 'Super Admin' };
    const latest = () => db.getRepository(Snapshot).findOneOrFail({ where: { projectId: 1 }, order: { id: 'DESC' } });
    await service.calculateProject(1);
    const original = await latest();
    expect(original).toMatchObject({ executedCount: 160, failedCount: 27, errorCount: 13, failureRate: '25.0000' });
    await policy.update(1, 1, { excluded: true, reason: 'Environment outage' }, actor);
    await service.calculateProject(1);
    const filtered = await latest();
    expect(filtered).toMatchObject({ executedCount: 60, failedCount: 7, errorCount: 3, failureRate: '16.6667', contributingRunCount: 2 });
    const summary = await reader.runSummaries(1, filtered.id);
    expect(summary.runs).toEqual(expect.arrayContaining([
      expect.objectContaining({ testRunId: 146, buildCount: 1, executedCount: 50, failedCount: 3, errorCount: 2, failureRate: 10 }),
      expect.objectContaining({ testRunId: 161, buildCount: 1, executedCount: 10, failureRate: 50 }),
    ]));
    expect(summary.evidence.complete).toBe(true);
    expect((await reader.contributors(1, filtered.id)).rows.map(row => row.executionId)).not.toContain(1);
    expect((await reader.runSummaries(1, original.id)).snapshot.failureRate).toBe(25);
    await policy.update(1, 1, { excluded: false, reason: 'Environment verified' }, actor);
    await service.calculateProject(1);
    expect((await latest()).failureRate).toBe('25.0000');
    const history = await db.query('SELECT * FROM automation_build_exclusions ORDER BY id');
    expect(history.map(row => row.excluded)).toEqual([true, false]);
    expect(history[0]).toMatchObject({ reason: 'Environment outage', actorId: 7, actorName: 'Super Admin' });
    for (const id of [1, 2, 3]) await policy.update(1, id, { excluded: true, reason: 'Invalid fixture' }, actor);
    await service.calculateProject(1);
    expect(await latest()).toMatchObject({ executedCount: 0, failedCount: 0, errorCount: 0, failureRate: null, contributingRunCount: 0 });
    await expect(policy.update(2, 1, { excluded: true, reason: 'Wrong project' }, actor)).rejects.toThrow('unavailable');
  });

  it('holds the owner project lock until the exclusion transaction commits', async () => {
    await execution(1, 146, 'completed', { passed: 1 });
    const [catalog, scopes] = catalogReviewDependencies(db);
    const lock = catalog.lockProject.bind(catalog);
    let observed!: () => void;
    let resume!: () => void;
    const held = new Promise<void>(resolve => { observed = resolve; });
    const release = new Promise<void>(resolve => { resume = resolve; });
    vi.spyOn(catalog, 'lockProject').mockImplementation(async (projectId, scope) => {
      const exists = await lock(projectId, scope);
      observed();
      await release;
      return exists;
    });
    const pending = new BuildExclusionsService(db, catalog, scopes).update(1, 1, { excluded: true, reason: 'Fixture outage' }, { id: 7 });
    const contender = db.createQueryRunner();
    try {
      await held;
      await contender.connect();
      await contender.startTransaction();
      await expect(contender.query('SELECT id FROM projects WHERE id=1 FOR UPDATE NOWAIT')).rejects.toMatchObject({ code: '55P03' });
      await contender.rollbackTransaction();
    } finally {
      if (contender.isTransactionActive) await contender.rollbackTransaction();
      await contender.release();
      resume();
    }
    await expect(pending).resolves.toMatchObject({ excluded: true, reason: 'Fixture outage' });
    await expect(new BuildExclusionsService(db, catalog, scopes).update(999, 1, { excluded: true, reason: 'Missing project' }, { id: 7 })).rejects.toThrow('Project unavailable');
  });

  it('rolls back an exclusion when the reporting settings write fails', async () => {
    await execution(1, 146, 'completed', { passed: 1 });
    await db.query(`CREATE FUNCTION reject_exclusion_settings() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'settings fixture failure'; END $$`);
    await db.query(`CREATE TRIGGER reject_exclusion_settings BEFORE INSERT OR UPDATE ON project_automation_reporting_settings FOR EACH ROW EXECUTE FUNCTION reject_exclusion_settings()`);
    try {
      await expect(new BuildExclusionsService(db, ...catalogReviewDependencies(db)).update(1, 1, { excluded: true, reason: 'Fixture outage' }, { id: 7 })).rejects.toThrow('settings fixture failure');
      expect(await db.query('SELECT * FROM automation_build_exclusions')).toEqual([]);
    } finally {
      await db.query('DROP TRIGGER reject_exclusion_settings ON project_automation_reporting_settings');
      await db.query('DROP FUNCTION reject_exclusion_settings()');
    }
  });

  it('fills excluded slots with the next eligible builds while keeping the cap at 30', async () => {
    for (let id = 1; id <= 31; id++) await execution(id, 146, 'completed', { passed: 9, error: 1 });
    await new BuildExclusionsService(db, ...catalogReviewDependencies(db)).update(1, 31, { excluded: true, reason: 'Infrastructure issue' }, { id: 7 });
    await service.calculateProject(1);
    const snapshot = await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 });
    expect(snapshot).toMatchObject({ executedCount: 300, errorCount: 30, failureRate: '10.0000' });
    const summary = await reader.runSummaries(1, snapshot.id);
    expect(summary.runs[0]).toMatchObject({ buildCount: 30, failureRate: 10 });
    const rows = (await reader.contributors(1, snapshot.id, 1, 100)).rows;
    expect(rows).toHaveLength(30);
    expect(rows.map(row => row.executionId)).toContain(1);
    expect(rows.map(row => row.executionId)).not.toContain(31);
  });

  async function reproduce() {
    await execution(358, 146, 'failed', { passed: 60, failed: 10, error: 4, skipped: 3 });
    await execution(359, 161, 'failed', { passed: 40, failed: 10 });
    await execution(360, 182, 'created', {}, null);
    await execution(350, 146, 'completed', { skipped: 7 });
    await execution(351, 146, 'failed', {}); // Dispatch failure.
    await execution(352, 146, 'partial', { failed: 10 }, null);
    await execution(353, 161, 'failed', { failed: 10 }, new Date(now.getTime() - 90 * 86400000 - 1));
    await execution(354, 200, 'failed', { failed: 10 });
    await execution(355, 201, 'failed', { failed: 10 });
    await execution(356, 202, 'failed', { failed: 10 });
  }

  it('includes 124 eligible failed-execution items and excludes unmeasured, unfinished and empty evidence', async () => {
    await reproduce();
    await service.calculateProject(1);
    const snapshot = await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 });
    expect(snapshot).toMatchObject({ selectedRunCount: 3, contributingRunCount: 2,
      executedCount: 124, failedCount: 20, errorCount: 4, failureRate: '19.3548' });
    expect((await db.getRepository(Source).find({ order: { executionId: 'ASC' } })).map(s => s.executionId)).toEqual([358, 359]);
    expect(await service.quality(1)).toMatchObject({ availability: 'ready', failureRate: 19.3548 });
  });

  it('saves finished partial counts and exposes the numeric rate through the dashboard reader and evidence', async () => {
    await reproduce();
    await execution(361, 182, 'partial', { passed: 2, failed: 1, error: 1, skipped: 2, not_executed: 1, other: 1, completed: 1, in_progress: 1 });
    await service.calculateProject(1);
    // PostgreSQL's now() is independent of the mocked application clock.
    await db.getRepository(Snapshot).update({ projectId: 1 }, { calculatedAt: now });
    const metric = new ErrorRateMetric({} as never, reader);
    const result = await metric.evaluate({ period: { kind: 'custom', from: '2026-10-27T00:00:00Z', to: '2026-10-28T00:00:00Z' } }, 1);
    expect(result.kind).toBe('automation_report');
    if (result.kind !== 'automation_report') throw new Error('Unexpected metric kind');
    expect(result.report).toMatchObject({ availability: 'ready', selectedRunCount: 3, contributingRunCount: 3,
      executedCount: 128, failedCount: 21, errorCount: 5, failureRate: 20.3125 });
    expect(result.history.latestOverall?.snapshotId).toBe(result.report.snapshotId);
    const evidence = await reader.contributors(1, result.report.snapshotId!);
    expect(evidence.evidence).toMatchObject({ complete: true, executedCount: 128, failedCount: 21, errorCount: 5 });
    expect(evidence.rows.find(r => r.executionId === 361)).toMatchObject({ executedCount: 4, failedCount: 1, errorCount: 1, failureRate: 50, navigation: { available: true } });
  });

  it.each([
    ['completed', { passed: 10 }, '0.0000'],
    ['failed', { failed: 8, error: 2 }, '100.0000'],
    ['timed_out', { passed: 8, error: 2 }, '20.0000'],
  ] as const)('uses item results for a finished %s execution', async (status, counts, rate) => {
    await execution(1, 182, status, counts);
    await service.calculateProject(1);
    expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 }))
      .toMatchObject({ executedCount: 10, failureRate: rate, contributingRunCount: 1 });
  });

  it('includes the exact 90-day boundary and retains each daily refresh', async () => {
    await execution(1, 146, 'partial', { passed: 1 }, new Date(now.getTime() - 90 * 86400000));
    await service.calculateProject(1);
    await service.calculateProject(1);
    expect(await db.getRepository(Snapshot).count()).toBe(2);
    expect((await db.getRepository(Snapshot).find()).every(s => s.executedCount === 1)).toBe(true);
  });

  it('retains the no-eligible-results state for excluded-only items', async () => {
    await execution(1, 146, 'failed', { skipped: 3, not_executed: 2, other: 1 });
    await service.calculateProject(1);
    expect(await db.getRepository(Snapshot).findOneByOrFail({ projectId: 1 }))
      .toMatchObject({ selectedRunCount: 3, contributingRunCount: 0, executedCount: 0, failureRate: null });
    expect(await db.getRepository(Source).count()).toBe(0);
    expect(await service.quality(1)).toMatchObject({ availability: 'no_eligible_results' });
  });
});
