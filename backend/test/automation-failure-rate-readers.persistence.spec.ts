import { DataSource, EntitySchema } from 'typeorm';
import { AddProjectAutomationFailureRateReporting1761100000000 } from '../src/platform/database/migrations/1761100000000-AddProjectAutomationFailureRateReporting';
import { TestRunExecution } from '../src/test-execution/domain/test-run-execution.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';
import { automationReaders, automationReporting, buildExclusions } from './fixtures/automation-reporting.fixture';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../src/test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from '../src/test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings as Settings } from '../src/test-execution/domain/project-automation-reporting-settings.entity';
/** Isolated fixture DB only, same disposable database as Part 1; run suites sequentially. */
describe.skipIf(!process.env.DASHBOARD_TEST_POSTGRES)(
  'Saved Error Rate PostgreSQL reads',
  () => {
    let db: DataSource, reader: ReturnType<typeof automationReaders>;
    let first: Snapshot, last: Snapshot;
    beforeAll(async () => {
      db = new DataSource({
        type: 'postgres',
        host: '127.0.0.1',
        port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35439),
        username: 'postgres',
        password: 'dashboard_test',
        database: 'dashboard_test',
        entities: [
          new EntitySchema({
            name: 'Snapshot',
            target: Snapshot,
            tableName: 'project_automation_failure_rate_snapshots',
            columns: {
              id: { type: Number, primary: true, generated: true },
              projectId: { type: Number },
              selectedRunCount: { type: Number },
              contributingRunCount: { type: Number },
              executedCount: { type: Number },
              failedCount: { type: Number },
              errorCount: { type: Number },
              failureRate: {
                type: 'numeric',
                precision: 7,
                scale: 4,
                nullable: true,
              },
              calculatedAt: { type: 'timestamp' },
            },
          }),
          new EntitySchema({
            name: 'Source',
            target: Source,
            tableName: 'project_automation_failure_rate_snapshot_sources',
            columns: {
              id: { type: Number, primary: true, generated: true },
              snapshotId: { type: Number },
              testRunId: { type: Number },
              testRunName: { type: String },
              executionId: { type: Number },
              executionIndex: { type: Number },
              finishedAt: { type: 'timestamp' },
              executedCount: { type: Number },
              failedCount: { type: Number },
              errorCount: { type: Number },
              failureRate: { type: 'numeric', precision: 7, scale: 4 },
            },
          }),
          new EntitySchema({
            name: 'Settings',
            target: Settings,
            tableName: 'project_automation_reporting_settings',
            columns: {
              projectId: { type: Number, primary: true },
              updatedAt: { type: 'timestamp' },
            },
          }),
          new EntitySchema({
            name: 'TestRun',
            target: TestRun,
            tableName: 'test_runs',
            columns: {
              id: { type: Number, primary: true },
              projectId: { type: Number },
            },
          }),
          new EntitySchema({
            name: 'TestRunExecution',
            target: TestRunExecution,
            tableName: 'test_run_executions',
            columns: {
              id: { type: Number, primary: true },
              testRunId: { type: Number },
              executionIndex: { type: Number },
              githubWorkflowUrl: { type: String, nullable: true },
            },
          }),
        ],
      });
      await db.initialize();
      await db.query(
        'DROP TABLE IF EXISTS project_automation_failure_rate_snapshot_sources, project_automation_failure_rate_snapshots, project_automation_reporting_settings, project_dashboard_automation_test_runs, test_run_executions, test_runs, dashboards, dashboard_preferences, audit_logs, projects, users CASCADE',
      );
      await db.query('CREATE TABLE projects (id integer PRIMARY KEY)');
      await db.query(
        'CREATE TABLE test_runs (id integer PRIMARY KEY, "projectId" integer)',
      );
      await db.query(
        'CREATE TABLE test_run_executions (id integer PRIMARY KEY, "testRunId" integer, "executionIndex" integer, "githubWorkflowUrl" varchar)',
      );
      await db.query('INSERT INTO projects VALUES (1),(2)');
      await db.query('INSERT INTO test_runs VALUES (11,1),(22,2)');
      await db.query(
        'INSERT INTO test_run_executions VALUES (101,11,3,NULL),(202,22,3,NULL)',
      );
      await new AddProjectAutomationFailureRateReporting1761100000000().up(
        db.createQueryRunner(),
      );
      const repo = db.getRepository(Snapshot);
      const base = {
        projectId: 1,
        selectedRunCount: 2,
        contributingRunCount: 1,
        executedCount: 10,
        failedCount: 2,
        errorCount: 1,
        failureRate: '30.0000',
      };
      first = await repo.save({
        ...base,
        calculatedAt: new Date('2026-10-01T00:00:00Z'),
      });
      await repo.save({
        ...base,
        calculatedAt: new Date('2026-10-02T00:10:00Z'),
      });
      last = await repo.save({
        ...base,
        failureRate: null,
        contributingRunCount: 0,
        executedCount: 0,
        failedCount: 0,
        errorCount: 0,
        calculatedAt: new Date('2026-10-02T00:10:00Z'),
      });
      await repo.save({
        ...base,
        calculatedAt: new Date('2026-10-04T00:00:00Z'),
      });
      await repo.save({
        ...base,
        projectId: 2,
        calculatedAt: new Date('2026-10-02T00:00:00Z'),
      });
      await db.getRepository(Source).save({
        snapshotId: first.id,
        testRunId: 11,
        testRunName: 'Saved run',
        executionId: 101,
        executionIndex: 3,
        finishedAt: new Date('2026-09-30T00:00:00Z'),
        executedCount: 10,
        failedCount: 2,
        errorCount: 1,
        failureRate: '30.0000',
      });
      reader = automationReaders(
        repo,
        db.getRepository(Source),
        db.getRepository(Settings),
        db.getRepository(TestRun),
        db.getRepository(TestRunExecution),
        {
          quality: async () => ({
            availability: 'not_configured',
            selectedRunCount: 0,
            calculatedAt: null,
          }),
        } as any,
      );
    });
    afterAll(async () => {
      if (db?.isInitialized) await db.destroy();
    });
    it('reads only this project in [from,to), sorts same-timestamp IDs, and preserves null latest and missing days', async () => {
      const h = await reader.history(1, {
        from: '2026-10-01T00:00:00Z',
        to: '2026-10-04T00:00:00Z',
      });
      expect(h.points).toHaveLength(3);
      expect(h.points[0].snapshotId).toBe(first.id);
      expect(h.latest?.snapshotId).toBe(last.id);
      expect(h.latest?.failureRate).toBeNull();
    expect(h.latestOverall?.calculatedAt).toBe('2026-10-04T00:00:00.000Z');
      expect(h.metadata.missingDays).toEqual(['2026-10-03']);
      expect(h.points[0].selectedRunCount).toBe(2);
      expect(h.current.selectedRunCount).toBe(0);
    });
    it('has no older/out-of-period fallback', async () => {
      expect(
        await reader.latestInPeriod(1, {
          from: '2026-10-05T00:00:00Z',
          to: '2026-10-06T00:00:00Z',
        }),
      ).toBeNull();
    });
    it('reconciles saved contributors with exact navigation and survives live deletion', async () => {
      let evidence = await reader.contributors(1, first.id);
      expect(evidence.evidence.complete).toBe(true);
      expect(evidence.rows[0].navigation.available).toBe(true);
      await db.query('DELETE FROM test_run_executions WHERE id=101');
      await db.query('DELETE FROM test_runs WHERE id=11');
      evidence = await reader.contributors(1, first.id);
      expect(evidence.rows[0].navigation.available).toBe(false);
      expect(evidence.rows[0].testRunName).toBe('Saved run');
      expect(evidence.snapshot.failureRate).toBe(30);
      expect(evidence.evidence.complete).toBe(true);
    });
    it('refuses cross-project snapshot access', async () => {
      await expect(reader.contributors(2, first.id)).rejects.toThrow(
        'unavailable',
      );
      await expect(reader.runSummaries(2, first.id)).rejects.toThrow('unavailable');
    });
    it('aggregates complete run totals beyond the build page and filters pagination within the saved snapshot', async () => {
      const snapshot = await db.getRepository(Snapshot).save({
        projectId: 1, selectedRunCount: 3, contributingRunCount: 2,
        executedCount: 101, failedCount: 2, errorCount: 0,
        failureRate: '1.9802', calculatedAt: new Date('2026-10-05T00:10:00Z'),
      });
      await db.getRepository(Source).save([
        ...Array.from({ length: 25 }, (_, i) => ({
          snapshotId: snapshot.id, testRunId: 11, testRunName: 'Daily',
          executionId: 1000 + i, executionIndex: i + 1,
          finishedAt: new Date(Date.UTC(2026, 8, i + 1)),
          executedCount: 4, failedCount: i === 0 ? 1 : 0, errorCount: 0,
          failureRate: i === 0 ? '25.0000' : '0.0000',
        })),
        {
          snapshotId: snapshot.id, testRunId: 22, testRunName: 'Weekly saved name',
          executionId: 2000, executionIndex: 1, finishedAt: new Date('2026-10-01T00:00:00Z'),
          executedCount: 1, failedCount: 1, errorCount: 0, failureRate: '100.0000',
        },
      ]);
      const summary = await reader.runSummaries(1, snapshot.id);
      expect(summary).toMatchObject({
        buildCount: 26, snapshot: { failureRate: 1.9802 }, evidence: { complete: true },
        runs: [
          { testRunId: 11, buildCount: 25, failureRate: 1 },
          { testRunId: 22, buildCount: 1, failureRate: 100 },
        ],
      });
      const page = await reader.contributors(1, snapshot.id, 2, 20, 11);
      expect(page.pagination).toEqual({ page: 2, limit: 20, total: 25, pages: 2 });
      expect(page.rows.map((build) => build.executionIndex)).toEqual([5, 4, 3, 2, 1]);
      expect(page.rows.every((build) => build.testRunId === 11)).toBe(true);
      expect(page.evidence.complete).toBe(true);
      expect(page.evidence.executedCount).toBe(101);
      await expect(reader.contributors(1, snapshot.id, 1, 20, 99)).rejects.toThrow('no saved contributors');
      await db.getRepository(Source).delete({ snapshotId: snapshot.id, executionId: 2000 });
      expect((await reader.runSummaries(1, snapshot.id)).evidence.complete).toBe(false);
    });
  },
);
