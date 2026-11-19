import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewInvalidGherkinCase, ReviewInvalidGherkinResponse } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import { ExecutionCatalogFacade } from '../../../test-management/public/execution-catalog.facade';
import { getTestCaseGherkinValidationMessage } from '../../../test-management/public/gherkin';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { AUTOMATED_REVIEW_MEMBERSHIP, MANUAL_REVIEW_MEMBERSHIP } from '../../domain/review/review.sql';

@Injectable()
export class ListTestRunInvalidGherkinCasesUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
    private readonly definitions: ExecutionCatalogFacade,
  ) {}

  /**
   * Source cases that would make the run's next execution fail Gherkin validation.
   * Membership mirrors the start gate (saved configured cases for automated runs,
   * current execution items for manual runs) and ignores automation coverage.
   */
  async execute(input: { projectId: number; runId: number; query: ReviewQueryDto }): Promise<ReviewInvalidGherkinResponse> {
    const { projectId, runId, query } = input;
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
}
