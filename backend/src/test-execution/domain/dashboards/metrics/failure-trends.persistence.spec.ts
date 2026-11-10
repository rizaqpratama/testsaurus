import { DataSource } from 'typeorm';
import { catalogReviewDependencies } from '../../../../../test/fixtures/catalog-review.fixture';
import { FailureTrendsService } from './failure-trends.service';

/** Dedicated disposable PostgreSQL fixture on port 35442; never point at app data. */
describe.skipIf(!process.env.FAILURE_TRENDS_TEST_POSTGRES)('Failure Trends PostgreSQL reader', () => {
  let db: DataSource;
  let trends: FailureTrendsService;
  const period = { kind: 'custom' as const, from: '2026-10-05T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' };
  beforeAll(async () => {
    db = new DataSource({ type: 'postgres', host: '127.0.0.1', port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35442), username: 'postgres', password: 'trends_test', database: 'trends_test', entities: [], synchronize: false });
    await db.initialize();
    await db.query('DROP TABLE IF EXISTS test_run_items, test_run_executions, test_runs, test_cases CASCADE');
    await db.query('CREATE TABLE test_cases (id integer PRIMARY KEY, "projectId" integer, "deletedAt" timestamptz)');
    await db.query('CREATE TABLE test_runs (id integer PRIMARY KEY, name text, "projectId" integer, "executionMode" text)');
    await db.query('CREATE TABLE test_run_executions (id integer PRIMARY KEY, "testRunId" integer, "executionIndex" integer, "finishedAt" timestamp, status text, "githubWorkflowUrl" text)');
    await db.query('CREATE TABLE test_run_items (id integer PRIMARY KEY, "testCaseId" integer, "tcRefId" text, "snapshotTitle" text, "snapshotSteps" jsonb, "outlineIdx" integer, "parentOutlineId" integer, "testRunId" integer, "testRunExecutionId" integer, "executionStatus" text)');
    await db.query('INSERT INTO test_cases VALUES (1,1),(2,1),(3,1),(4,2)');
    await db.query("INSERT INTO test_runs VALUES (10,'Automation',1,'automated'),(11,'Manual',1,'manual'),(12,'Foreign',2,'automated')");
    for (let index = 1; index <= 12; index++) {
      const status = index <= 8 ? 'failed' : index <= 10 ? 'error' : 'passed';
      await db.query('INSERT INTO test_run_executions VALUES ($1,10,$2,$3,$4,NULL)', [100 + index, index, `2026-10-07T${String(index).padStart(2, '0')}:00:00`, index <= 10 ? 'failed' : 'completed']);
      await db.query('INSERT INTO test_run_items VALUES ($1,1,$2,$3,NULL,NULL,NULL,10,$4,$5)', [200 + index, 'TC-1', 'Login', 100 + index, status]);
    }
    await db.query("INSERT INTO test_run_executions VALUES (130,10,13,'2026-10-06T08:00:00','failed',NULL),(131,10,14,'2026-10-06T09:00:00','failed',NULL),(132,10,15,'2026-10-06T10:00:00','failed',NULL),(140,11,1,'2026-10-07T04:00:00','failed',NULL),(141,12,1,'2026-10-07T04:00:00','failed',NULL),(142,10,16,'2026-10-07T13:00:00','running',NULL)");
    await db.query(`INSERT INTO test_run_items VALUES
      (330,3,NULL,'Outline',NULL,NULL,NULL,10,130,'failed'),
      (331,3,'TC-3#0','Row A','{"rawContent":"Scenario: A"}',0,330,10,130,'failed'),
      (332,3,NULL,'Outline',NULL,NULL,NULL,10,131,'failed'),
      (333,3,'TC-3#0','Row A','{"rawContent":"Scenario: A"}',0,332,10,131,'error'),
      (334,2,'TC-2','Single',NULL,NULL,NULL,10,132,'failed'),
      (340,1,'TC-1','Login',NULL,NULL,NULL,11,140,'failed'),
      (341,4,'TC-4','Foreign',NULL,NULL,NULL,12,141,'failed'),
      (342,1,'TC-1','Login',NULL,NULL,NULL,10,142,'failed')`);
    trends = new FailureTrendsService(db, { currentStates: async () => [{ testCaseId: 1, tcRefId: 'TC-1', sourceFingerprint: 'normal', state: 'healthy' }] } as any, ...catalogReviewDependencies(db));
  });
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  it('keeps empty days null and reconciles all qualifying period results', async () => {
    const result = await trends.trend(1, period);
    expect(result.days.map((day) => [day.day, day.qualifyingCount, day.failureCount, day.failurePercentage])).toEqual([
      ['2026-10-05', 0, 0, null], ['2026-10-06', 3, 3, 100], ['2026-10-07', 12, 10, 10 / 12 * 100],
    ]);
    expect(result.excludedAmbiguousCount).toBe(0);
  });

  it('ranks recurring scenarios without a last-ten cap and keeps current health separate', async () => {
    const result = await trends.ranking(1, period, 'failure_count', 1, 1);
    expect(result.total).toBe(2);
    expect(result.rows[0]).toMatchObject({ tcRefId: 'TC-1', failureCount: 10, qualifyingCount: 12, currentHealth: 'healthy' });
    const second = await trends.ranking(1, period, 'failure_percentage', 1, 1);
    expect(second.rows[0]).toMatchObject({ tcRefId: 'TC-3#0', failureCount: 2, qualifyingCount: 2, currentHealth: 'not_applicable' });
    const evidence = await trends.contributors(1, second.period, null, second.rows[0].key, 1, 20);
    expect(evidence.total).toBe(2);
    expect(evidence.rows.map((row) => row.outcome)).toEqual(['error', 'failed']);
    expect(evidence.rows.map((row) => row.executionIndex)).toEqual([14, 13]);
    const day = await trends.contributors(1, result.period, '2026-10-07', null, 1, 20);
    expect(day.total).toBe(12);
  });
});
