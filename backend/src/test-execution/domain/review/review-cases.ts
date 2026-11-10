import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewCase, ReviewCaseResponse, ReviewQueue, ReviewRun } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import { ReviewQueryDto } from './review-query.dto';
import { AUTOMATED_REVIEW_MEMBERSHIP, MANUAL_REVIEW_MEMBERSHIP, MEASURED_REVIEW_MEMBERSHIP, reviewRunColumns, STALE_REVIEW_PREDICATE } from './review.sql';

/**
 * The review queue read: the workspace queues and one run's review share this
 * query, so counts, page rows and run context always come from one repeatable-read
 * snapshot with the same membership definition.
 */
@Injectable()
export class ReviewCases {
  constructor(
    private readonly db: DataSource,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
  ) {}

  async list(projectId: number, queue: ReviewQueue, query: ReviewQueryDto, runId?: number): Promise<ReviewCaseResponse> {
    // One repeatable-read snapshot keeps counts, page rows and run context consistent.
    return this.db.transaction('REPEATABLE READ', async (em) => {
      let run: ReviewCaseResponse['run'];
      if (runId !== undefined) {
        [run] = await em.query('SELECT id, name, "executionMode" FROM test_runs WHERE id = $1 AND "projectId" = $2', [runId, projectId]);
        if (!run) throw new NotFoundException('Test run not found in this project');
      }
      const page = query.page ?? 1;
      const limit = query.limit ?? 100;
      const params: unknown[] = [projectId];
      let predicate = queue === 'stale'
        ? STALE_REVIEW_PREDICATE
        : `(SELECT COUNT(DISTINCT run.id) ${MEASURED_REVIEW_MEMBERSHIP}) > 1`;
      if (run) {
        params.push(runId!);
        predicate = run.executionMode === 'automated'
          ? `${STALE_REVIEW_PREDICATE} AND EXISTS (SELECT 1 ${AUTOMATED_REVIEW_MEMBERSHIP} AND run.id = $2)`
          : `tc."automationTestCoverage" = 'stale' AND EXISTS (SELECT 1 ${MANUAL_REVIEW_MEMBERSHIP} AND run.id = $2)`;
      }
      const candidates = await this.catalog.reviewCandidates(projectId, query, this.scopes.current()!);
      params.push(JSON.stringify(candidates));
      const source = `jsonb_to_recordset($${params.length}::jsonb) tc(id integer, "projectId" integer, "refId" text, title text, "automationTestCoverage" text)`;
      const where = `FROM ${source} WHERE tc."projectId" = $1 AND ${predicate}`;
      const [count] = await em.query(`SELECT COUNT(*)::int AS total ${where}`, params);
      const cases: ReviewCase[] = await em.query(`SELECT tc.id, tc."refId", tc.title, tc."automationTestCoverage"
        ${where} ORDER BY lower(tc.title), tc.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit]);
      if (cases.length && runId === undefined) {
        const membership = queue === 'multiple-measured-runs' ? MEASURED_REVIEW_MEMBERSHIP : AUTOMATED_REVIEW_MEMBERSHIP;
        // One round trip for every page's bounded run previews, not N+1 queries.
        // Membership's composite primary key guarantees one row per case/run.
        const contexts: (ReviewRun & { caseId: number; runCount: number })[] = await em.query(`
          SELECT tc.id AS "caseId", context.* FROM jsonb_to_recordset($3::jsonb) tc(id integer, "projectId" integer)
          CROSS JOIN LATERAL (
            SELECT ${reviewRunColumns('tc.id')}, COUNT(*) OVER ()::int AS "runCount"
            ${membership} ORDER BY lower(run.name), run.id LIMIT 3
          ) context WHERE tc."projectId" = $1 AND tc.id = ANY($2::int[])`, [projectId, cases.map((tc) => tc.id), JSON.stringify(cases.map(tc => ({ id: tc.id, projectId })))]);
        for (const tc of cases) {
          const rows = contexts.filter((context) => context.caseId === tc.id);
          tc.runCount = rows[0]?.runCount ?? 0;
          tc.runs = rows.map(({ caseId: _caseId, runCount: _runCount, ...context }) => context);
        }
      } else {
        for (const tc of cases) { tc.runCount = 1; tc.runs = []; }
      }
      let measuredRunCount: number | undefined;
      if (queue === 'multiple-measured-runs') {
        const [measured] = await em.query(`SELECT COUNT(DISTINCT run.id)::int AS total
          FROM project_dashboard_automation_test_runs selection JOIN test_runs run ON run.id = selection."testRunId"
          WHERE selection."projectId" = $1 AND run."projectId" = $1 AND run."executionMode" = 'automated'`, [projectId]);
        measuredRunCount = measured.total;
      }
      return { data: cases, meta: { page, limit, total: count.total, pages: Math.ceil(count.total / limit), timestamp: new Date().toISOString() }, run, measuredRunCount };
    });
  }
}
