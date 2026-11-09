import { ProjectStats } from '@testsaurus/shared';
import { DataSource, EntitySchema } from 'typeorm';
import { GetProjectExecutionOverviewUseCase } from '../src/test-execution/features/get-project-execution-overview/get-project-execution-overview.use-case';
import { Folder } from '../src/test-management/domain/folder.entity';
import { ProjectTestCoverageSnapshot as Snapshot } from '../src/test-management/domain/project-test-coverage-snapshot.entity';
import { Project } from '../src/test-management/domain/project.entity';
import { Tag } from '../src/test-management/domain/tag.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { GetProjectOverviewUseCase } from '../src/test-management/features/get-project-overview/get-project-overview.use-case';
import { ProjectExecutionOverviewRegistry } from '../src/test-management/public/project-execution-overview.registry';
import { TestRunExecution } from '../src/test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../src/test-execution/domain/test-run-item.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';
import { coverageSliceFixture } from './fixtures/coverage-slices.fixture';

// Opt in only against a dedicated disposable PostgreSQL instance, never app data.
describe.skipIf(!process.env.OVERVIEW_TEST_POSTGRES_PORT)('Project overview PostgreSQL aggregates', () => {
  let db: DataSource;
  let service: { getStats(projectId: number): Promise<ProjectStats> };
  const id = { type: Number, primary: true };
  const number = { type: Number };
  const text = { type: String };
  const date = { type: 'timestamp' as const };

  beforeAll(async () => {
    db = new DataSource({
      type: 'postgres', host: '127.0.0.1', port: Number(process.env.OVERVIEW_TEST_POSTGRES_PORT),
      username: 'postgres', database: 'testsaurus_overview_test', dropSchema: true, synchronize: true,
      entities: [
        new EntitySchema<Project>({ name: 'Project', target: Project, tableName: 'projects', columns: { id, name: text } }),
        new EntitySchema<TestCase>({ name: 'TestCase', target: TestCase, tableName: 'test_cases', columns: {
          id, projectId: number, status: text, priority: text, title: text, refId: text,
          automationTestCoverage: { ...text, nullable: true }, isEmbedded: { type: Boolean },
          folderId: { ...number, nullable: true }, createdAt: date,
        } }),
        new EntitySchema<TestRun>({ name: 'TestRun', target: TestRun, tableName: 'test_runs', columns: {
          id, projectId: number, name: text, status: text, currentExecutionId: { ...number, nullable: true }, createdAt: date,
        }, relations: { items: { type: 'one-to-many', target: 'TestRunItem', inverseSide: 'testRun' } } }),
        new EntitySchema<TestRunExecution>({ name: 'TestRunExecution', target: TestRunExecution, tableName: 'test_run_executions', columns: {
          id, testRunId: number, status: text, createdAt: date, finishedAt: { ...date, nullable: true },
        }, relations: {
          testRun: { type: 'many-to-one', target: 'TestRun', joinColumn: { name: 'testRunId' } },
          items: { type: 'one-to-many', target: 'TestRunItem', inverseSide: 'execution' },
        } }),
        new EntitySchema<TestRunItem>({ name: 'TestRunItem', target: TestRunItem, tableName: 'test_run_items', columns: {
          id, testRunId: number, testRunExecutionId: number, executionStatus: text,
          parentOutlineId: { ...number, nullable: true }, assignedTo: { ...text, nullable: true },
        }, relations: {
          testRun: { type: 'many-to-one', target: 'TestRun', joinColumn: { name: 'testRunId' } },
          execution: { type: 'many-to-one', target: 'TestRunExecution', joinColumn: { name: 'testRunExecutionId' } },
        } }),
        new EntitySchema<Tag>({ name: 'Tag', target: Tag, tableName: 'tags', columns: { id, projectId: number, name: text, color: text } }),
        new EntitySchema<Folder>({ name: 'Folder', target: Folder, tableName: 'folders', columns: {
          id, projectId: number, name: text, parentId: { ...number, nullable: true }, position: number,
        } }),
        new EntitySchema<TestSuite>({ name: 'TestSuite', target: TestSuite, tableName: 'test_suites', columns: { id } }),
        new EntitySchema<Snapshot>({ name: 'Snapshot', target: Snapshot, tableName: 'project_test_coverage_snapshots', columns: {
          id: { ...id, generated: true }, projectId: number, captureDate: { type: 'date' }, calculatedAt: { type: 'timestamptz' },
          definitionVersion: number, source: text, eligibleCount: number, autoCount: number, categoryCounts: { type: 'jsonb' },
          coveragePercent: { type: 'numeric', precision: 7, scale: 4, nullable: true }, availability: text, complete: { type: Boolean },
        } }),
      ],
    });
    await db.initialize();
    await db.query('DROP TABLE IF EXISTS test_case_tags');
    await db.query('CREATE TABLE test_case_tags ("testCaseId" integer, "tagId" integer)');
    await db.query("INSERT INTO projects VALUES (1,'Customer Service'),(3,'Middle Mile'),(4,'Recovery'),(5,'Empty'),(6,'All auto')");
    let nextId = 1;
    async function cases(projectId: number, status: string, category: string, count: number, embedded = false) {
      await db.query(`INSERT INTO test_cases (id,"projectId",status,priority,title,"refId","automationTestCoverage","isEmbedded","createdAt")
        SELECT $1+n,$2,$3,'medium','Case','TC-' || ($1+n),$4,$5,'2026-09-01' FROM generate_series(0,$6::int-1) n`,
      [nextId, projectId, status, category, embedded, count]);
      nextId += count;
    }
    await cases(1, 'active', 'stale', 171);
    await cases(1, 'active', 'skipped', 2);
    await cases(1, 'draft', 'manual', 19);
    await cases(1, 'deprecated', 'skipped', 48);
    await cases(1, 'deprecated', 'skipped', 1, true);
    await cases(3, 'active', 'auto', 502);
    await cases(3, 'active', 'skipped', 895);
    await cases(3, 'active', 'manual', 34);
    await cases(3, 'active', 'manual', 22, true);
    await cases(3, 'active', 'other', 155);
    await cases(3, 'draft', 'auto', 78);
    await cases(3, 'draft', 'other', 158);
    await cases(4, 'active', 'auto', 40);
    await cases(4, 'active', 'stale', 84);
    await cases(4, 'active', 'manual', 1);
    await cases(4, 'draft', 'auto', 62);
    await cases(4, 'draft', 'manual', 29);
    await cases(6, 'active', 'auto', 5);
    await db.query(`INSERT INTO test_runs VALUES
      (10,1,'Older run, later reruns','pending',109,'2026-01-01'),
      (11,1,'Newer run, earlier finish','completed',110,'2026-10-01'),
      (12,1,'Timed out','timed_out',NULL,'2026-10-02'),
      (13,1,'Partial','partial',NULL,'2026-10-03'),
      (40,4,'Recovery OPV2','failed',400,'2026-09-30')`);
    for (let index = 0; index < 7; index++) {
      await db.query('INSERT INTO test_run_executions VALUES ($1,10,$2,$3,$4)',
        [100 + index, index === 6 ? 'failed' : 'completed', '2026-01-01', `2026-10-0${index + 1}T01:00:00`]);
      await db.query('INSERT INTO test_run_items VALUES ($1,10,$2,$3,NULL,NULL)', [1000 + index, 100 + index, 'passed']);
    }
    await db.query(`INSERT INTO test_run_executions VALUES
      (109,10,'running','2026-10-08',NULL),
      (110,11,'completed','2026-10-01','2026-10-01T02:00:00'),
      (400,40,'failed','2026-09-30','2026-09-30T03:00:00')`);
    // Latest failed execution: two passing examples, a failed standalone case,
    // and an error. The failed outline parent is a rollup, not a fifth outcome.
    await db.query(`DELETE FROM test_run_items WHERE "testRunExecutionId" = 106`);
    await db.query(`INSERT INTO test_run_items VALUES
      (2000,10,106,'failed',NULL,NULL),
      (2001,10,106,'passed',2000,NULL),(2002,10,106,'passed',2000,NULL),
      (2003,10,106,'failed',NULL,NULL),(2004,10,106,'error',NULL,NULL),
      (2005,10,106,'skipped',NULL,NULL),(2006,10,106,'not_executed',NULL,NULL),
      (2007,10,106,'other',NULL,NULL),
      (2008,10,109,'passed',NULL,NULL),(2010,11,110,'failed',NULL,NULL),
      (4000,40,400,'skipped',NULL,NULL)`);
    const executionOverview = new ProjectExecutionOverviewRegistry();
    const executionQuery = new GetProjectExecutionOverviewUseCase(db.getRepository(TestRun), db.getRepository(TestRunItem), db.getRepository(TestRunExecution));
    executionOverview.register((projectId) => executionQuery.execute({ projectId }));
    const query = new GetProjectOverviewUseCase(executionOverview, db.getRepository(Project), db.getRepository(TestCase), db.getRepository(Tag), db.getRepository(Folder));
    service = { getStats: (projectId) => query.execute({ projectId }) };
  });

  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('reconciles the MCP populations with the approved coverage definition', async () => {
    const cs = await service.getStats(1);
    const mm = await service.getStats(3);
    const recovery = await service.getStats(4);
    expect(cs.testCases.total).toBe(241);
    expect(cs.coverage).toMatchObject({ eligibleCount: 171, autoCount: 0, staleCount: 171, coveragePercent: 0 });
    expect(mm.testCases.total).toBe(1844);
    expect(mm.coverage).toMatchObject({ eligibleCount: 536, autoCount: 502, manualCount: 34, coveragePercent: 93.6567 });
    expect(recovery.testCases.total).toBe(216);
    expect(recovery.coverage).toMatchObject({ eligibleCount: 125, autoCount: 40, staleCount: 84, coveragePercent: 32 });
  });

  it('handles no eligible cases and all-auto cases', async () => {
    expect((await service.getStats(5)).coverage).toMatchObject({ eligibleCount: 0, coveragePercent: null });
    expect((await service.getStats(6)).coverage).toMatchObject({ eligibleCount: 5, coveragePercent: 100 });
  });

  it('counts every run status, including a failed run as the sole project run', async () => {
    expect((await service.getStats(4)).testRuns).toMatchObject({ total: 1, byStatus: { failed: 1 } });
    expect((await service.getStats(1)).testRuns).toMatchObject({ total: 4, byStatus: { pending: 1, timed_out: 1, partial: 1, completed: 1 } });
  });

  it('takes the latest five finished executions and avoids outline rollup double counts', async () => {
    const trend = (await service.getStats(1)).testRuns.passRateTrend;
    expect(trend.map(x => x.executionId)).toEqual([102, 103, 104, 105, 106]);
    expect(trend[trend.length - 1]).toMatchObject({ id: 10, passCount: 2, failCount: 1, errorCount: 1, executedCount: 4, passRate: 50 });
  });

  it('keeps a skipped-only latest execution unavailable', async () => {
    const trend = (await service.getStats(4)).testRuns.passRateTrend;
    expect(trend[trend.length - 1]).toMatchObject({ executedCount: 0, passRate: null });
  });

  it('uses leaf results for the recent-run summary too', async () => {
    await db.query('UPDATE test_runs SET "currentExecutionId" = 106 WHERE id = 10');
    const recent = (await service.getStats(1)).testRuns.recent.find(run => run.id === 10);
    expect(recent).toMatchObject({ itemCount: 7, passCount: 2, failCount: 1, errorCount: 1, skipCount: 1 });
  });

  it('reflects a classification change on the next request', async () => {
    expect((await service.getStats(6)).coverage.coveragePercent).toBe(100);
    await db.query(`UPDATE test_cases SET "automationTestCoverage" = 'stale' WHERE id = (SELECT min(id) FROM test_cases WHERE "projectId" = 6)`);
    expect((await service.getStats(6)).coverage).toMatchObject({ autoCount: 4, staleCount: 1, coveragePercent: 80 });
  });

  it('agrees with a captured snapshot while retaining the overall test-case total', async () => {
    await db.query("INSERT INTO projects VALUES (7,'Eligibility regression')");
    await db.query(`INSERT INTO test_cases (id,"projectId",status,priority,title,"refId","automationTestCoverage","isEmbedded","createdAt") VALUES
      (10000,7,'active','high','Auto','TC-10000','auto',false,now()),
      (10001,7,'active','medium','Modified','TC-10001','modified',false,now()),
      (10002,7,'active','high','Stale','TC-10002','stale',false,now()),
      (10003,7,'active','medium','Manual','TC-10003','manual',false,now()),
      (10004,7,'active','low','Low','TC-10004','auto',false,now()),
      (10005,7,'active','critical','Critical','TC-10005','auto',false,now()),
      (10006,7,'active','high','Skipped','TC-10006','skipped',false,now()),
      (10007,7,'active','medium','Other','TC-10007','other',false,now()),
      (10008,7,'active','medium','Legacy','TC-10008','legacy',false,now()),
      (10009,7,'active','medium','Null','TC-10009',NULL,false,now()),
      (10010,7,'draft','high','Draft','TC-10010','auto',false,now()),
      (10011,7,'active','high','Embedded','TC-10011','auto',true,now())`);
    const overview = await service.getStats(7);
    await coverageSliceFixture(db, db.getRepository(Project)).captureProject(7);
    const snapshot = await db.getRepository(Snapshot).findOneByOrFail({ projectId: 7 });
    expect(overview.testCases.total).toBe(12);
    expect(overview.coverage).toMatchObject({ eligibleCount: 4, autoCount: 1, coveragePercent: 25 });
    expect(snapshot).toMatchObject({ definitionVersion: 2, eligibleCount: overview.coverage.eligibleCount,
      autoCount: overview.coverage.autoCount, coveragePercent: '25.0000',
      categoryCounts: { auto: 1, modified: 1, stale: 1, manual: 1, skipped: 0, other: 0, unknown: 0 } });
  });
});
