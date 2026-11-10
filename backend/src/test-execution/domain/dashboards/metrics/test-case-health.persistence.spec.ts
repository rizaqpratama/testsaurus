import { DataSource, EntitySchema } from 'typeorm';
import { vi } from 'vitest';
import { catalogReviewDependencies } from '../../../../../test/fixtures/catalog-review.fixture';
import { IndexTestCaseHealthEvidence1761600000000 } from '../../../../platform/database/migrations/1761600000000-IndexTestCaseHealthEvidence';
import { TestCase } from '../../../../test-management/domain/test-case.entity';
import { TestCaseHealthService } from './test-case-health.service';

/** Dedicated disposable PostgreSQL fixture on 35441; never run against application data. */
describe.skipIf(!process.env.HEALTH_TEST_POSTGRES)('Test Case Health PostgreSQL reader', () => {
  let db: DataSource;
  let health: TestCaseHealthService;
  const now = new Date('2026-10-08T06:00:00.000Z');
  beforeAll(async () => {
    db = new DataSource({ type: 'postgres', host: '127.0.0.1', port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35441),
      username: 'postgres', password: 'health_test', database: 'health_test',
      entities: [new EntitySchema({ name: 'TestCase', target: TestCase, tableName: 'test_cases', columns: {
        id: { type: Number, primary: true }, refId: { type: String, nullable: true }, title: { type: String },
        content: { type: 'text' }, projectId: { type: Number }, automationTestCoverage: { type: String },
        status: { type: String }, isEmbedded: { type: Boolean },
      } })], synchronize: false });
    await db.initialize();
    await db.query('DROP TABLE IF EXISTS test_run_items, test_run_executions, test_runs, test_cases CASCADE');
    await db.query('CREATE TABLE test_cases (id integer PRIMARY KEY, "refId" text, title text, content text, "projectId" integer, "automationTestCoverage" text, status text, "isEmbedded" boolean, "deletedAt" timestamptz)');
    await db.query('CREATE TABLE test_runs (id integer PRIMARY KEY, name text, "projectId" integer, "executionMode" text)');
    await db.query('CREATE TABLE test_run_executions (id integer PRIMARY KEY, "testRunId" integer, "executionIndex" integer, "finishedAt" timestamp, status text, "githubWorkflowUrl" text)');
    await db.query('CREATE TABLE test_run_items (id integer PRIMARY KEY, "testCaseId" integer, "tcRefId" text, "snapshotSteps" jsonb, "testRunId" integer, "testRunExecutionId" integer, "executionStatus" text)');
    await new IndexTestCaseHealthEvidence1761600000000().up(db.createQueryRunner());
    await db.query(`INSERT INTO test_cases VALUES
      (1,'TC-1','Login','Scenario: Login',1,'auto','active',false),
      (2,'TC-2','Empty','Scenario: Empty',1,'auto','active',false),
      (3,'TC-3','Manual','Scenario: Manual',1,'manual','active',false),
      (4,'TC-4','Other project','Scenario: Other',2,'auto','active',false)`);
    await db.query("INSERT INTO test_runs VALUES (10,'Smoke',1,'automated'),(11,'Manual',1,'manual'),(12,'Other',2,'automated')");
    await db.query(`INSERT INTO test_run_executions VALUES
      (100,10,1,'2026-10-07T05:00:00','failed',NULL),
      (101,10,2,'2026-10-08T05:00:00','completed',NULL),
      (102,10,3,'2026-08-01T11:00:00','completed',NULL),
      (103,10,4,'2026-10-08T04:00:00','running',NULL),
      (104,11,1,'2026-10-08T04:00:00','completed',NULL),
      (105,12,1,'2026-10-08T04:00:00','completed',NULL)`);
    await db.query(`INSERT INTO test_run_items VALUES
      (1,1,'TC-1',NULL,10,100,'failed'),
      (2,1,'TC-1',NULL,10,101,'passed'),
      (3,1,'TC-1',NULL,10,102,'passed'),
      (4,1,'TC-1',NULL,10,103,'failed'),
      (5,1,'TC-1',NULL,11,104,'passed'),
      (6,4,'TC-4',NULL,12,105,'failed'),
      (7,2,'TC-2',NULL,10,101,'skipped')`);
    health = new TestCaseHealthService(db, ...catalogReviewDependencies(db));
  });
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('filters period and nonterminal/manual/project results before choosing the latest N', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
    // Freeze the evaluation instant through the detail API.
    const flaky = await health.page(1, { historyWindowSize: 2, recencyDays: 30 }, 'flaky', '', 1, 20, now.toISOString());
    expect(flaky.summary.counts).toEqual({ healthy: 0, flaky: 1, failing: 0, unknown: 1 });
    expect(flaky.scenarios[0]).toMatchObject({ tcRefId: 'TC-1', passedCount: 1, sampleCount: 2, latestOutcome: 'passed' });
    expect(flaky.scenarios[0].evidence.map((row) => row.executionIndex)).toEqual([2, 1]);
    const unknown = await health.page(1, { historyWindowSize: 2, recencyDays: 30 }, 'unknown', '', 1, 20, now.toISOString());
    expect(unknown.scenarios[0]).toMatchObject({ tcRefId: 'TC-2', excludedCount: 1, sampleCount: 0 });
    } finally { vi.useRealTimers(); }
  });
});
