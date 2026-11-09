import { CACHE_MANAGER, Cache } from '@nestjs/cache-manager';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ReviewCase, ReviewCaseResponse, ReviewInvalidGherkinCase, ReviewInvalidGherkinResponse, ReviewPromotionResponse, ReviewPromotionResult, ReviewQueue, ReviewRun } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import type { AuditActor } from '../../../identity/public/audit-record';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogCasesFacade } from '../../../test-management/public/catalog-cases.facade';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { getTestCaseGherkinValidationMessage } from '../../../test-management/public/gherkin';
import { ReviewQueryDto } from './review-query.dto';
import { AUTOMATED_REVIEW_MEMBERSHIP, MANUAL_REVIEW_MEMBERSHIP, MEASURED_REVIEW_MEMBERSHIP, STALE_REVIEW_PREDICATE } from './review.sql';

@Injectable()
export class ReviewService {
  private readonly logger = new Logger(ReviewService.name);

  constructor(
    private readonly db: DataSource,
    private readonly testCases: CatalogCasesFacade,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly definitions: ExecutionCatalogFacade,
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
            SELECT ${this.runColumns('tc.id')}, COUNT(*) OVER ()::int AS "runCount"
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

  /**
   * Source cases that would make the run's next execution fail Gherkin validation.
   * Membership mirrors the start gate (saved configured cases for automated runs,
   * current execution items for manual runs) and ignores automation coverage.
   */
  async listInvalidGherkin(projectId: number, runId: number, query: ReviewQueryDto): Promise<ReviewInvalidGherkinResponse> {
    return this.db.transaction('REPEATABLE READ', async (em) => {
      const [run] = await em.query('SELECT id, name, "executionMode" FROM test_runs WHERE id = $1 AND "projectId" = $2', [runId, projectId]);
      if (!run) throw new NotFoundException('Test run not found in this project');
      const membership = run.executionMode === 'automated' ? AUTOMATED_REVIEW_MEMBERSHIP : MANUAL_REVIEW_MEMBERSHIP;
      const scope = this.scopes.current()!;
      const projectCases = (await this.catalog.projectCaseIds(projectId, scope)).map((id) => ({ id, projectId }));
      const members: { id: number }[] = await em.query(
        `SELECT tc.id FROM jsonb_to_recordset($3::jsonb) tc(id integer, "projectId" integer)
         WHERE tc."projectId" = $1 AND EXISTS (SELECT 1 ${membership} AND run.id = $2)`, [projectId, runId, JSON.stringify(projectCases)]);
      const rows = members.length ? await this.definitions.runnableDefinitions(members.map((member) => member.id), scope) : [];
      rows.sort((a, b) => {
        const left = a.title.toLowerCase();
        const right = b.title.toLowerCase();
        return left < right ? -1 : left > right ? 1 : a.id - b.id;
      });
      const invalid: ReviewInvalidGherkinCase[] = [];
      for (const row of rows) {
        const reason = getTestCaseGherkinValidationMessage(row.content ?? '');
        if (reason) invalid.push({ id: row.id, refId: row.refId, title: row.title, reason });
      }
      const page = query.page ?? 1;
      const limit = query.limit ?? 100;
      return {
        data: invalid.slice((page - 1) * limit, page * limit),
        meta: { page, limit, total: invalid.length, pages: Math.ceil(invalid.length / limit), timestamp: new Date().toISOString() },
        run: { id: run.id, name: run.name, executionMode: run.executionMode },
      };
    });
  }

  private runs(em: Pick<DataSource, 'query'>, projectId: number, caseId: number, queue: ReviewQueue, page: number, limit: number): Promise<ReviewRun[]> {
    const membership = (queue === 'stale' ? AUTOMATED_REVIEW_MEMBERSHIP : MEASURED_REVIEW_MEMBERSHIP)
      .replaceAll('tc.id', '$1').replaceAll('tc."projectId"', '$2');
    return em.query(`SELECT ${this.runColumns('$1')}
      ${membership} ORDER BY lower(run.name), run.id LIMIT $3 OFFSET $4`, [caseId, projectId, limit, (page - 1) * limit]);
  }

  private runColumns(caseId: string): string {
    return `run.id, run.name, run."executionMode",
      (SELECT config.branch FROM test_run_automation_configs config WHERE config."testRunId" = run.id) AS branch,
      (SELECT selection->'rowIndexes' FROM test_run_automation_configs config,
        LATERAL jsonb_array_elements(config."outlineSelections") selection
        WHERE config."testRunId" = run.id AND (selection->>'testCaseId')::int = ${caseId} LIMIT 1) AS "outlineRowIndexes"`;
  }

  async listRuns(projectId: number, caseId: number, queue: ReviewQueue, query: ReviewQueryDto) {
    return this.db.transaction('REPEATABLE READ', async (em) => {
      const tc = (await this.catalog.projectCaseIds(projectId, this.scopes.current()!)).includes(caseId);
      if (!tc) throw new NotFoundException('Test case not found in this project');
      const membership = (queue === 'stale' ? AUTOMATED_REVIEW_MEMBERSHIP : MEASURED_REVIEW_MEMBERSHIP)
        .replaceAll('tc.id', '$1').replaceAll('tc."projectId"', '$2');
      const [count] = await em.query(`SELECT COUNT(DISTINCT run.id)::int AS total ${membership}`, [caseId, projectId]);
      const { page = 1, limit = 100 } = query;
      return { data: await this.runs(em, projectId, caseId, queue, page, limit), meta: { page, limit, total: count.total, pages: Math.ceil(count.total / limit) } };
    });
  }

  async promote(projectId: number, ids: number[], actor: AuditActor, runId?: number): Promise<ReviewPromotionResponse> {
    if (!ids.length || ids.length > 100 || ids.some((id) => !Number.isSafeInteger(id) || id < 1)) {
      throw new BadRequestException('Submit between 1 and 100 positive case IDs');
    }
    if (runId !== undefined) {
      const [run] = await this.db.query('SELECT id FROM test_runs WHERE id = $1 AND "projectId" = $2', [runId, projectId]);
      if (!run) throw new NotFoundException('Test run not found in this project');
    }
    const results: ReviewPromotionResult[] = [];
    for (const id of [...new Set(ids)]) {
      try {
        const result = await this.db.transaction(async (em): Promise<ReviewPromotionResult> => {
          // Lock the source before inspecting coverage. Repeated/concurrent requests
          // see the committed coverage and cannot produce a second audit transition.
          const tc = await this.catalog.lockReviewCase(projectId, id, this.scopes.current()!);
          if (!tc) return { id, status: 'skipped', reason: 'Case is no longer available in this project.' };
          if (tc.automationTestCoverage !== 'stale') return { id, status: 'skipped', reason: 'Coverage is no longer stale.' };
          let membership = AUTOMATED_REVIEW_MEMBERSHIP;
          let membershipAlias = 'membership';
          const membershipParams = [id, projectId];
          if (runId !== undefined) {
            // Stabilize mode/current execution before choosing run-scoped membership.
            // A new execution must not replace the one whose case we are approving.
            const [run] = await em.query('SELECT "executionMode" FROM test_runs WHERE id = $1 AND "projectId" = $2 FOR SHARE', [runId, projectId]);
            if (!run) return { id, status: 'skipped', reason: 'Test run is no longer available in this project.' };
            if (run.executionMode === 'manual') {
              membership = MANUAL_REVIEW_MEMBERSHIP;
              membershipAlias = 'item';
            }
            membership += ' AND run.id = $3';
            membershipParams.push(runId);
          }
          // Hold qualifying membership and run rows until the source/audit commit.
          const members = await em.query(`SELECT 1
            ${membership.replaceAll('tc.id', '$1').replaceAll('tc."projectId"', '$2')}
            FOR SHARE OF ${membershipAlias}, run`, membershipParams);
          if (!members.length) return { id, status: 'skipped', reason: runId === undefined
            ? 'No configured automated run membership remains.' : 'Case no longer belongs to this run\'s current review membership.' };
          await this.catalog.promoteReviewedCase(projectId, id, this.scopes.current()!);
          // Audit and coverage commit atomically. A failed audit rolls back this case.
          await em.query(`INSERT INTO audit_logs ("entityType", "entityId", "projectId", action, "actorId", "actorSub", diff)
            VALUES ('TestCase', $1, $2, 'updated', $3, $4, $5::jsonb)`, [id, projectId, actor.id, actor.sub, JSON.stringify({
            before: { automationTestCoverage: 'stale' }, after: { automationTestCoverage: 'auto' },
            changes: { automationTestCoverage: { old: 'stale', new: 'auto' } },
          })]);
          return { id, status: 'success' };
        });
        results.push(result);
      } catch (error) {
        this.logger.warn(`Promotion failed for case ${id}: ${error instanceof Error ? error.message : 'unknown error'}`);
        results.push({ id, status: 'failed', reason: 'Could not promote this case. Retry to recheck its current eligibility.' });
      }
    }
    if (results.some((r) => r.status === 'success')) {
      // Do not misreport committed writes as failures if the cache is unavailable.
      try {
        await this.testCases.invalidateProjectCaches(projectId);
        await Promise.all(results.filter((r) => r.status === 'success').map((r) => this.cache.del(`audit:actors:TestCase:${r.id}`)));
      } catch (error) {
        this.logger.error('Review promotion committed but cache invalidation failed', error);
      }
    }
    return { results };
  }
}
