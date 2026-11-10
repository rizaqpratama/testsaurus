import type { TestCaseFilter, WidgetData } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { catalogReviewDependencies } from '../../../../../test/fixtures/catalog-review.fixture';
import { DashboardAccessPolicy } from '../dashboard-access.policy';
import { WidgetRegistry } from '../widget.registry';
import { TestCaseFilterPieMetric } from './test-case-filter-pie.metric';

/** Dedicated disposable PostgreSQL fixture, shared with the dashboard persistence suite. */
describe.skipIf(!process.env.FILTER_PIE_TEST_POSTGRES)('Pie Chart PostgreSQL counts', () => {
  let db: DataSource;
  let metric: TestCaseFilterPieMetric;
  beforeAll(async () => {
    db = new DataSource({ type: 'postgres', host: '127.0.0.1', port: Number(process.env.MIGRATION_TEST_POSTGRES_PORT ?? 35439),
      username: 'postgres', password: 'dashboard_test', database: 'dashboard_test' });
    await db.initialize();
    await db.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await db.query('DROP TABLE IF EXISTS test_case_metadata, test_case_tags, tags, test_cases, folders CASCADE');
    await db.query('CREATE TABLE folders (id integer PRIMARY KEY, name text)');
    await db.query('CREATE TABLE test_cases (id integer PRIMARY KEY, "projectId" integer, "folderId" integer, "refId" text, title text, content text, status text, priority text, "automationTestCoverage" text, "isEmbedded" boolean, "deletedAt" timestamptz)');
    await db.query('CREATE TABLE tags (id integer PRIMARY KEY, name text)');
    await db.query('CREATE TABLE test_case_tags ("testCaseId" integer, "tagId" integer)');
    await db.query('CREATE TABLE test_case_metadata ("testCaseId" integer, key text, value text)');
    await db.query("INSERT INTO folders VALUES (1, 'Payments')");
    await db.query(`INSERT INTO test_cases VALUES
      (1,1,1,'QA-1','Login','Scenario: Account access','active','high','auto',false),
      (2,1,NULL,'QA-2','Checkout','Scenario: Purchase','draft','low','manual',true),
      (3,1,NULL,'ZEBRA-987654321','Archive','Scenario: Historic','deprecated','critical','stale',false),
      (4,1,NULL,'QA-4','Profile','Scenario: Update details','active','medium','modified',false),
      (5,2,1,'QA-5','Login','Scenario: Account access','active','high','auto',false),
      (6,1,NULL,'QA-6','Ignored','Scenario: Deferred','draft','low','skipped',false),
      (7,1,NULL,'QA-7','Unclassified','Scenario: Miscellaneous','active','low','other',false)`);
    await db.query("INSERT INTO tags VALUES (1,'Smoke'),(2,'Regression'),(3,'SMOKE')");
    await db.query('INSERT INTO test_case_tags VALUES (1,1),(1,2),(1,3),(2,2),(5,1)');
    await db.query(`INSERT INTO test_case_metadata VALUES
      (1,'browser','Chrome Desktop'),(1,'os','Linux'),(1,'browser','Chrome Mobile'),
      (2,'browser','Chrome Desktop'),(2,'os','Windows'),(5,'browser','Chrome Desktop'),(5,'os','Linux')`);
    metric = new TestCaseFilterPieMetric(new WidgetRegistry(new DashboardAccessPolicy({} as any)), db, ...catalogReviewDependencies(db));
  });
  afterAll(async () => { if (db?.isInitialized) await db.destroy(); });

  async function counts(filters: TestCaseFilter[], projectId = 1) {
    const data = await metric.evaluate({ segments: filters.map((filter, i) => ({ id: `s${i}`, label: `Segment ${i}`, filter })) }, projectId);
    return (data as Extract<WidgetData, { kind: 'category_series' }>).categories.map(c => c.value);
  }

  it('counts all current records including drafts, deprecated, embedded and every coverage state', async () => {
    expect(await counts([{}, { q: '  ', status: [], priority: [], coverage: [], tags: [], metadata: [] }])).toEqual([6, 6]);
    expect(await counts([{}], 2)).toEqual([1]);
    expect(await counts([{}], 999)).toEqual([0]);
  });

  it('handles each filter, OR within enum groups and AND between filter groups', async () => {
    expect(await counts([
      { status: ['active'] }, { status: ['draft', 'deprecated'] }, { priority: ['high'] },
      { coverage: ['auto', 'manual'] }, { status: ['active'], priority: ['high'], coverage: ['auto'] },
      { status: ['active'], priority: ['critical'] },
    ])).toEqual([3, 3, 1, 2, 1, 0]);
    expect(await counts([{ status: ['active'], priority: ['high'], coverage: ['auto'], q: 'Login', tags: ['sMoKe'], metadata: [{ key: 'browser', value: 'chrome' }, { key: 'os', value: 'Linux' }] }])).toEqual([1]);
  });

  it('retains keyword matches across title, content, reference, folder, tags and fuzzy spelling', async () => {
    expect(await counts([
      { q: 'Login' }, { q: 'Purchase' }, { q: 'ZEBRA-987654321' }, { q: 'Payments' },
      { q: 'Regression' }, { q: 'Logn' }, { q: 'zzzzzzzzzzzz' },
    ])).toEqual([1, 1, 1, 1, 2, 1, 0]);
  });

  it('matches tags case-insensitively with OR semantics without duplicating records', async () => {
    expect(await counts([{ tags: ['SMOKE'] }, { tags: ['smoke', 'regression'] }, { tags: ['missing'] }])).toEqual([1, 2, 0]);
  });

  it('uses exact metadata keys, case-insensitive substring values and AND across pairs', async () => {
    expect(await counts([
      { metadata: [{ key: 'browser', value: 'cHrOmE' }] },
      { metadata: [{ key: 'Browser', value: 'Chrome' }] },
      { metadata: [{ key: 'browser', value: 'chrome' }, { key: 'os', value: 'linux' }] },
      { metadata: [{ key: 'browser', value: 'Chrome Desktop' }, { key: 'browser', value: 'Mobile' }] },
    ])).toEqual([2, 0, 1, 1]);
  });

  it('does not deduplicate overlapping segments or add Other', async () => {
    expect(await counts([{}, {}, { tags: ['missing'] }])).toEqual([6, 6, 0]);
  });

  it('keeps one snapshot when a test case changes between segment counts', async () => {
    const originalTransaction = db.transaction.bind(db);
    const transaction = vi.spyOn(db, 'transaction').mockImplementation((async (isolation, run) =>
      originalTransaction(isolation, async manager => {
        const originalQuery = manager.query.bind(manager);
        let calls = 0;
        vi.spyOn(manager, 'query').mockImplementation(async (sql, params) => {
          const rows = await originalQuery(sql, params);
          if (++calls === 1) await db.query("UPDATE test_cases SET status='deprecated' WHERE id=1");
          return rows;
        });
        return run(manager);
      })) as DataSource['transaction']);
    try {
      expect(await counts([{ status: ['active'] }, { status: ['active'] }])).toEqual([3, 3]);
    } finally {
      transaction.mockRestore();
      await db.query("UPDATE test_cases SET status='active' WHERE id=1");
    }
  });
});
