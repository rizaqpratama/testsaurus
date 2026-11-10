import { TEST_CASE_AUTOMATION_COVERAGES } from '@testsaurus/shared';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { ReviewCases } from '../src/test-execution/domain/review/review-cases';
import { ReviewPromotion } from '../src/test-execution/domain/review/review-promotion';
import { ReviewQueryDto } from '../src/test-execution/domain/review/review-query.dto';
import { ListReviewAnomalyCaseRunsUseCase } from '../src/test-execution/features/list-review-anomaly-case-runs/list-review-anomaly-case-runs.use-case';
import { catalogReviewDependencies } from './fixtures/catalog-review.fixture';

/** The review operations over one database handle, each built from the production collaborator it runs on. */
function reviewService(database: unknown, testCases: unknown, cacheStore: unknown, source: DataSource) {
  const [catalog, scopes] = catalogReviewDependencies(source);
  const cases = new ReviewCases(database as DataSource, catalog, scopes);
  const promotion = new ReviewPromotion(database as DataSource, testCases as any, cacheStore as any, catalog, scopes);
  const caseRuns = new ListReviewAnomalyCaseRunsUseCase(database as DataSource, catalog, scopes);
  return {
    list: (projectId: number, queue: Parameters<ReviewCases['list']>[1], query: ReviewQueryDto, runId?: number) => cases.list(projectId, queue, query, runId),
    listRuns: (projectId: number, caseId: number, queue: Parameters<ReviewCases['list']>[1], query: ReviewQueryDto) => caseRuns.execute({ projectId, caseId, queue, query }),
    promote: (projectId: number, ids: number[], actor: { id: number; sub: string }, runId?: number) => promotion.promote(projectId, ids, actor, runId),
  };
}

/** Opt in with an isolated PostgreSQL URL. Only a uniquely named test schema is modified. */
describe.skipIf(!process.env.REVIEW_TEST_POSTGRES)('Review PostgreSQL queries and promotion', () => {
  const schema = `review_test_${randomUUID().replaceAll('-', '')}`;
  let db: DataSource;
  let service: ReturnType<typeof reviewService>;
  const invalidate = vi.fn().mockResolvedValue(undefined);
  const cache = { del: vi.fn().mockResolvedValue(undefined) };
  const actor = { id: 42, sub: 'auth0|reviewer' };
  const query = (overrides: Partial<ReviewQueryDto> = {}) => Object.assign(new ReviewQueryDto(), overrides);

  beforeAll(async () => {
    db = new DataSource({ type: 'postgres', url: process.env.REVIEW_TEST_POSTGRES, extra: { options: `-c search_path=${schema}` } });
    await db.initialize();
    await db.query(`CREATE SCHEMA "${schema}"`);
    await db.query(`CREATE TABLE test_cases (id int PRIMARY KEY, "refId" text, title text, "projectId" int,
      "automationTestCoverage" text, status text DEFAULT 'draft', priority text DEFAULT 'medium', "updatedAt" timestamp DEFAULT now(), "deletedAt" timestamptz)`);
    await db.query(`CREATE TABLE tags (id int PRIMARY KEY, name text)`);
    await db.query(`CREATE TABLE test_case_tags ("testCaseId" int, "tagId" int)`);
    await db.query(`CREATE TABLE test_case_metadata ("testCaseId" int, key text, value text)`);
    await db.query(`CREATE TABLE test_runs (id int PRIMARY KEY, name text, "projectId" int, "executionMode" text, "currentExecutionId" int)`);
    await db.query(`CREATE TABLE test_run_configured_test_cases ("testRunId" int REFERENCES test_runs ON DELETE CASCADE,
      "testCaseId" int REFERENCES test_cases ON DELETE CASCADE, PRIMARY KEY ("testRunId", "testCaseId"))`);
    await db.query(`CREATE TABLE test_run_items (id serial PRIMARY KEY, "testRunId" int, "testCaseId" int, "testRunExecutionId" int)`);
    await db.query(`CREATE TABLE test_run_automation_configs ("testRunId" int PRIMARY KEY REFERENCES test_runs ON DELETE CASCADE,
      branch text, "outlineSelections" jsonb DEFAULT '[]')`);
    await db.query(`CREATE TABLE project_dashboard_automation_test_runs ("projectId" int, "testRunId" int REFERENCES test_runs ON DELETE CASCADE,
      PRIMARY KEY ("projectId", "testRunId"))`);
    await db.query(`CREATE TABLE audit_logs (id serial PRIMARY KEY, "entityType" text, "entityId" int, "projectId" int,
      action text, "actorId" int, "actorSub" text, diff jsonb, "createdAt" timestamp DEFAULT now())`);
    service = reviewService(db, { invalidateProjectCaches: invalidate }, cache, db);
  });

  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(`DROP SCHEMA "${schema}" CASCADE`);
      await db.destroy();
    }
  });

  beforeEach(async () => {
    vi.clearAllMocks();
    await db.query('TRUNCATE test_run_configured_test_cases, test_run_automation_configs, project_dashboard_automation_test_runs, test_run_items, test_cases, test_runs, audit_logs, tags, test_case_tags, test_case_metadata');
    await db.query(`INSERT INTO test_runs VALUES
      (10,'Measured Main',1,'automated',100),(11,'Measured Feature',1,'automated',101),
      (12,'Unmeasured',1,'automated',102),(13,'Manual',1,'manual',200),
      (14,'Other project',2,'automated',300),(15,'Never dispatched',1,'automated',NULL)`);
    await db.query(`INSERT INTO test_cases (id,"refId",title,"projectId","automationTestCoverage",status) VALUES
      (1,'TC-1','Outline',1,'stale','deprecated'),(2,'TC-2','History only',1,'stale','active'),
      (3,'TC-3','Manual only',1,'stale','draft'),(4,'TC-4','Already auto',1,'auto','active'),
      (5,NULL,'New configuration',1,'stale','draft'),(6,'TC-6','Manual coverage duplicate',1,'manual','draft'),
      (7,'OTHER-7','Other project',2,'stale','active'),(8,'TC-8','Old manual execution',1,'stale','draft')`);
    await db.query(`INSERT INTO test_run_configured_test_cases VALUES (10,1),(11,1),(10,4),(15,5),(10,6),(11,6),(14,7),
      (10,7),(14,2)`); // Deliberately inconsistent cross-project memberships must not leak.
    await db.query(`INSERT INTO project_dashboard_automation_test_runs VALUES (1,10),(1,11),(2,14),(1,14)`);
    await db.query(`INSERT INTO test_run_items ("testRunId","testCaseId","testRunExecutionId") VALUES
      (10,2,90),(10,1,100),(10,1,100),(10,1,91),(13,3,200),(13,3,200),(13,8,199)`);
    await db.query(`INSERT INTO test_run_automation_configs VALUES
      (10,'main','[{"testCaseId":1,"rowIndexes":[0]}]'),
      (11,'feature','[{"testCaseId":1,"rowIndexes":[1]}]'),(15,'main','[]')`);
  });

  it('uses current stale source cases and configured automated membership without status filtering', async () => {
    const result = await service.list(1, 'stale', query());
    expect(result.data.map((tc) => tc.id).sort()).toEqual([1, 5]);
    expect(result.meta).toMatchObject({ total: 2, limit: 100, pages: 1 });
    expect(result.data.find((tc) => tc.id === 1)).toMatchObject({ runCount: 2 });
    const perRun = await service.list(1, 'stale', query(), 10);
    expect(perRun.data.map((tc) => tc.id)).toEqual([1]);
    expect(perRun.run).toEqual({ id: 10, name: 'Measured Main', executionMode: 'automated' });
    expect((await service.list(1, 'stale', query(), 15)).data.map((tc) => tc.id)).toEqual([5]);
  });

  it('deduplicates manual current-execution membership and never unions history', async () => {
    const result = await service.list(1, 'stale', query(), 13);
    expect(result.data.map((tc) => tc.id)).toEqual([3]);
    expect(result.meta.total).toBe(1);
  });

  it('rejects run/case direct links in the wrong project', async () => {
    await expect(service.list(1, 'stale', query(), 14)).rejects.toThrow('not found');
    await expect(service.listRuns(1, 7, 'stale', query())).rejects.toThrow('not found');
    expect((await service.list(2, 'stale', query())).data.map((tc) => tc.id)).toEqual([7]);
    expect((await service.listRuns(1, 1, 'stale', query())).data.some((run) => run.id === 14)).toBe(false);
  });

  it('counts distinct measured automated runs regardless of coverage, branches or outline subsets', async () => {
    const result = await service.list(1, 'multiple-measured-runs', query());
    expect(result.meta.total).toBe(2);
    expect(result.measuredRunCount).toBe(2);
    expect(result.data.map((tc) => tc.id).sort()).toEqual([1, 6]);
    expect(result.data.find((tc) => tc.id === 1)?.runs).toEqual([
      expect.objectContaining({ id: 11, branch: 'feature', outlineRowIndexes: [1] }),
      expect.objectContaining({ id: 10, branch: 'main', outlineRowIndexes: [0] }),
    ]);
    await db.query(`INSERT INTO test_run_configured_test_cases VALUES (12,4),(13,4)`);
    await db.query(`INSERT INTO project_dashboard_automation_test_runs VALUES (1,13)`);
    expect((await service.list(1, 'multiple-measured-runs', query())).data.map((tc) => tc.id).sort()).toEqual([1, 6]);
  });

  it.each(TEST_CASE_AUTOMATION_COVERAGES)('does not filter duplicate membership by coverage %s', async (coverage) => {
    await db.query(`UPDATE test_cases SET "automationTestCoverage" = $1 WHERE id = 1`, [coverage]);
    expect((await service.list(1, 'multiple-measured-runs', query())).data.some((tc) => tc.id === 1)).toBe(true);
  });

  it('reflects removal, unmeasurement, deletion and current coverage changes immediately', async () => {
    await db.query(`DELETE FROM test_run_configured_test_cases WHERE "testCaseId" = 1 AND "testRunId" = 11`);
    expect((await service.list(1, 'multiple-measured-runs', query())).data.map((tc) => tc.id)).toEqual([6]);
    await db.query(`DELETE FROM project_dashboard_automation_test_runs WHERE "testRunId" = 11`);
    expect((await service.list(1, 'multiple-measured-runs', query())).meta.total).toBe(0);
    await db.query(`UPDATE test_cases SET "automationTestCoverage" = 'auto' WHERE id = 1`);
    expect((await service.list(1, 'stale', query(), 10)).meta.total).toBe(0);
    await db.query(`DELETE FROM test_runs WHERE id = 15`);
    expect((await service.list(1, 'stale', query())).meta.total).toBe(0);
    await db.query(`DELETE FROM project_dashboard_automation_test_runs`);
    expect((await service.list(1, 'multiple-measured-runs', query())).measuredRunCount).toBe(0);
  });

  it('paginates 500+ distinct cases deterministically and searches before counting', async () => {
    await db.query(`INSERT INTO test_cases (id,title,"projectId","automationTestCoverage")
      SELECT n, 'Repeated title', 1, 'stale' FROM generate_series(1000,1500) n`);
    await db.query(`INSERT INTO test_run_configured_test_cases SELECT 10,n FROM generate_series(1000,1500) n`);
    const pages = await Promise.all([1, 2, 3, 4, 5, 6].map((page) => service.list(1, 'stale', query({ page, q: 'Repeated' }))));
    expect(pages[0].meta).toMatchObject({ total: 501, limit: 100, pages: 6 });
    const ids = pages.flatMap((page) => page.data.map((tc) => tc.id));
    expect(ids).toEqual(Array.from({ length: 501 }, (_, i) => i + 1000));
    expect(new Set(ids).size).toBe(501);
    expect((await service.list(1, 'stale', query({ q: 'TC-1' }))).data.map((tc) => tc.id)).toEqual([1]);
    expect((await service.list(1, 'stale', query({ q: '5' }))).data.some((tc) => tc.id === 5)).toBe(true);
    expect((await service.list(1, 'stale', query({ q: '%' }))).meta.total).toBe(0);
  });

  it('intersects every shared filter with eligible cases without multiplying collection matches', async () => {
    await db.query(`UPDATE test_cases SET priority = 'high' WHERE id IN (1,3,7)`);
    await db.query(`INSERT INTO tags VALUES (1,'Smoke'),(2,'Regression')`);
    await db.query(`INSERT INTO test_case_tags VALUES (1,1),(1,2),(3,1),(7,1)`);
    await db.query(`INSERT INTO test_case_metadata VALUES (1,'area','Checkout web'),(1,'area','Checkout app'),
      (1,'env','production'),(3,'area','Checkout web'),(3,'env','production'),(7,'area','Checkout web'),(7,'env','production')`);
    const filters = { priority: ['high'], automationTestCoverage: ['stale'], tags: ['smoke', 'regression'],
      metadata: [{ key: 'area', value: 'CHECKOUT' }, { key: 'env', value: 'prod' }] };
    for (const [queue, runId, status, expected] of [
      ['stale', undefined, ['deprecated', 'active'], [1]],
      ['multiple-measured-runs', undefined, ['deprecated'], [1]],
      ['stale', 10, ['deprecated'], [1]],
      ['stale', 13, ['draft'], [3]],
    ] as const) {
      const result = await service.list(1, queue, query({ ...filters, status: [...status] }), runId);
      expect(result.data.map((tc) => tc.id)).toEqual(expected);
      expect(result.meta.total).toBe(1);
    }
    expect((await service.list(1, 'stale', query({ automationTestCoverage: ['auto'] }))).meta.total).toBe(0);
    expect((await service.list(1, 'multiple-measured-runs', query({ automationTestCoverage: ['manual'] }))).data.map((tc) => tc.id)).toEqual([6]);
    expect((await service.list(1, 'stale', query({ ...filters, metadata: [{ key: 'area', value: 'missing' }] }))).meta.total).toBe(0);
    expect((await service.list(1, 'stale', query({ tags: ["Smoke' OR TRUE --"] }))).meta.total).toBe(0);
  });

  it('filters before the 100-case page boundary and keeps filtered totals distinct', async () => {
    await db.query(`INSERT INTO test_cases (id,title,"projectId","automationTestCoverage",priority)
      SELECT n, 'Filtered case', 1, 'stale', CASE WHEN n % 2 = 0 THEN 'high' ELSE 'low' END
      FROM generate_series(1000,1500) n`);
    await db.query(`INSERT INTO test_run_configured_test_cases SELECT 10,n FROM generate_series(1000,1500) n`);
    const result = await service.list(1, 'stale', query({ page: 2, priority: ['high'] }));
    expect(result.meta).toMatchObject({ total: 251, pages: 3, page: 2, limit: 100 });
    expect(result.data).toHaveLength(100);
    expect(result.data[0].id).toBe(1200);
    expect(result.data.every((tc) => tc.id % 2 === 0)).toBe(true);
  });

  it('bounds run previews but makes every counted run inspectable with pagination', async () => {
    await db.query(`INSERT INTO test_runs SELECT n, 'Extra run ' || n, 1, 'automated', NULL FROM generate_series(1000,1105) n`);
    await db.query(`INSERT INTO test_run_configured_test_cases SELECT n,1 FROM generate_series(1000,1105) n`);
    const tc = (await service.list(1, 'stale', query())).data.find((tc) => tc.id === 1)!;
    expect(tc.runCount).toBe(108);
    expect(tc.runs).toHaveLength(3);
    const first = await service.listRuns(1, 1, 'stale', query());
    const second = await service.listRuns(1, 1, 'stale', query({ page: 2 }));
    expect(first.meta.total).toBe(108);
    expect(first.data).toHaveLength(100);
    expect(second.data).toHaveLength(8);
    expect(new Set([...first.data, ...second.data].map((run) => run.id)).size).toBe(108);
  });

  it('promotes source coverage with actor/diff audit and cache invalidation, preserving history', async () => {
    const history = await db.query('SELECT * FROM test_run_items ORDER BY id');
    const result = await service.promote(1, [1, 1, 5], actor);
    expect(result.results).toEqual([{ id: 1, status: 'success' }, { id: 5, status: 'success' }]);
    const logs = await db.query('SELECT * FROM audit_logs ORDER BY "entityId"');
    expect(logs).toHaveLength(2);
    expect(logs[0]).toMatchObject({ actorId: 42, actorSub: actor.sub, entityType: 'TestCase', projectId: 1,
      diff: { before: { automationTestCoverage: 'stale' }, after: { automationTestCoverage: 'auto' }, changes: { automationTestCoverage: { old: 'stale', new: 'auto' } } } });
    expect(invalidate).toHaveBeenCalledWith(1);
    expect(cache.del).toHaveBeenCalledWith('audit:actors:TestCase:1');
    expect(await db.query('SELECT * FROM test_run_items ORDER BY id')).toEqual(history);
    expect((await service.list(1, 'stale', query())).meta.total).toBe(0);
    expect((await service.promote(1, [1], actor)).results[0].status).toBe('skipped');
    expect((await db.query('SELECT * FROM audit_logs')).length).toBe(2);
    await db.query(`UPDATE test_cases SET "automationTestCoverage" = 'stale' WHERE id = 1`);
    expect((await service.list(1, 'stale', query())).data.map((tc) => tc.id)).toEqual([1]);
  });

  it('skips changed coverage, removed membership and inaccessible cases without overwrites', async () => {
    await db.query(`DELETE FROM test_run_configured_test_cases WHERE "testCaseId" = 5`);
    expect((await service.promote(1, [4, 5, 7, 999], actor)).results.map((r) => r.status)).toEqual(['skipped', 'skipped', 'skipped', 'skipped']);
    expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(0);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([{ runId: 10, caseId: 1 }, { runId: 13, caseId: 3 }, { runId: 15, caseId: 5 }])(
    'promotes current review source $caseId in run $runId without altering execution history', async ({ runId, caseId }) => {
      const history = await db.query('SELECT * FROM test_run_items ORDER BY id');
      expect((await service.promote(1, [caseId], actor, runId)).results).toEqual([{ id: caseId, status: 'success' }]);
      expect((await service.list(1, 'stale', query(), runId)).meta.total).toBe(0);
      expect(await db.query('SELECT * FROM test_run_items ORDER BY id')).toEqual(history);
      expect((await db.query('SELECT * FROM audit_logs'))[0]).toMatchObject({ entityId: caseId, actorId: actor.id,
        diff: { changes: { automationTestCoverage: { old: 'stale', new: 'auto' } } } });
      expect((await service.promote(1, [caseId], actor, runId)).results[0].status).toBe('skipped');
      expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(1);
    },
  );

  it('rejects wrong-project runs and skips cases outside the selected run\'s current membership', async () => {
    await expect(service.promote(1, [1], actor, 14)).rejects.toThrow('Test run not found in this project');
    expect((await service.promote(1, [2, 3, 5, 7], actor, 10)).results.every((r) => r.status === 'skipped')).toBe(true);
    expect((await service.promote(1, [1, 8], actor, 13)).results.every((r) => r.status === 'skipped')).toBe(true);
    expect((await service.promote(1, [3], actor)).results[0].status).toBe('skipped');
    await db.query('DELETE FROM test_run_configured_test_cases WHERE "testRunId" = 10 AND "testCaseId" = 1');
    expect((await service.promote(1, [1], actor, 10)).results[0].status).toBe('skipped');
    expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(0);
    // Membership in another automated run still qualifies only for the workspace action.
    expect((await service.promote(1, [1], actor)).results[0].status).toBe('success');
  });

  it('rechecks a manual run\'s current execution after waiting for its lock', async () => {
    const advancing = db.createQueryRunner();
    await advancing.connect();
    await advancing.startTransaction();
    try {
      await advancing.query('UPDATE test_runs SET "currentExecutionId" = 201 WHERE id = 13');
      let observed!: () => void;
      const reached = new Promise<void>((resolve) => { observed = resolve; });
      const wrapped = { query: db.query.bind(db), transaction: (fn: any) => db.transaction((em) => fn({ query: (sql: string, params: any[]) => {
        if (sql.startsWith('SELECT "executionMode"') && sql.includes('FOR SHARE')) observed();
        return em.query(sql, params);
      } })) };
      const checking = reviewService(wrapped, { invalidateProjectCaches: invalidate }, cache, db).promote(1, [3], actor, 13);
      await reached;
      await advancing.commitTransaction();
      expect((await checking).results[0].status).toBe('skipped');
      expect((await db.query('SELECT "automationTestCoverage" FROM test_cases WHERE id = 3'))[0].automationTestCoverage).toBe('stale');
      expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(0);
    } finally {
      if (advancing.isTransactionActive) await advancing.rollbackTransaction();
      await advancing.release();
    }
  });

  it('serializes concurrent promotion so only one transition/audit exists', async () => {
    const results = await Promise.all([service.promote(1, [1], actor), service.promote(1, [1], actor)]);
    expect(results.flatMap((r) => r.results.map((r) => r.status)).sort()).toEqual(['skipped', 'success']);
    expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(1);
  });

  it.each([{ runId: 10, caseId: 1 }, { runId: 13, caseId: 3 }])(
    'serializes concurrent promotion in run $runId to one coverage transition', async ({ runId, caseId }) => {
      const results = await Promise.all([service.promote(1, [caseId], actor, runId), service.promote(1, [caseId], actor, runId)]);
      expect(results.flatMap((r) => r.results.map((r) => r.status)).sort()).toEqual(['skipped', 'success']);
      expect(await db.query('SELECT * FROM audit_logs')).toHaveLength(1);
    },
  );

  it('rechecks membership when removal commits while promotion is acquiring eligibility locks', async () => {
    const remover = db.createQueryRunner();
    await remover.connect();
    await remover.startTransaction();
    try {
      await remover.query(`DELETE FROM test_run_configured_test_cases WHERE "testCaseId" = 5`);
      let observed!: () => void;
      const reached = new Promise<void>((resolve) => { observed = resolve; });
      const wrapped = { transaction: (fn: any) => db.transaction((em) => fn({ query: (sql: string, params: any[]) => {
        if (sql.includes('FOR SHARE OF membership')) observed();
        return em.query(sql, params);
      } })) };
      const checking = reviewService(wrapped, { invalidateProjectCaches: invalidate }, cache, db).promote(1, [5], actor);
      await reached;
      await remover.commitTransaction();
      expect((await checking).results[0].status).toBe('skipped');
      expect((await db.query('SELECT "automationTestCoverage" FROM test_cases WHERE id = 5'))[0].automationTestCoverage).toBe('stale');
    } finally {
      if (remover.isTransactionActive) await remover.rollbackTransaction();
      await remover.release();
    }
  });

  it('rolls back failed audit writes per case and supports partial-failure retry', async () => {
    await db.query(`CREATE FUNCTION reject_review_audit() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW."entityId" = 1 THEN RAISE EXCEPTION 'test audit failure'; END IF; RETURN NEW; END $$`);
    await db.query('CREATE TRIGGER reject_review_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_review_audit()');
    try {
      const result = await service.promote(1, [1, 5], actor);
      expect(result.results.map((r) => r.status)).toEqual(['failed', 'success']);
      expect((await db.query('SELECT "automationTestCoverage" FROM test_cases WHERE id = 1'))[0].automationTestCoverage).toBe('stale');
      expect((await db.query('SELECT * FROM audit_logs')).length).toBe(1);
    } finally {
      await db.query('DROP TRIGGER reject_review_audit ON audit_logs');
      await db.query('DROP FUNCTION reject_review_audit()');
    }
    expect((await service.promote(1, [1], actor)).results[0].status).toBe('success');
  });

  it('rejects invalid or oversized batches', async () => {
    for (const ids of [[], Array.from({ length: 101 }, (_, i) => i + 1), [0], [-1], [1.5]]) {
      await expect(service.promote(1, ids, actor)).rejects.toThrow('between 1 and 100');
    }
  });
});
