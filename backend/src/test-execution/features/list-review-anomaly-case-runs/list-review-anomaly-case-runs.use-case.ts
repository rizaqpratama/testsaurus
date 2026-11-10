import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { ReviewQueue, ReviewRun } from '@testsaurus/shared';
import { DataSource } from 'typeorm';
import { DATABASE_TRANSACTION_SCOPES, DatabaseTransactionScopes } from '../../../platform/public/database-transaction-scopes';
import { CatalogReviewFacade } from '../../../test-management/public/catalog-review.facade';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';
import { AUTOMATED_REVIEW_MEMBERSHIP, MEASURED_REVIEW_MEMBERSHIP, reviewRunColumns } from '../../domain/review/review.sql';

@Injectable()
export class ListReviewAnomalyCaseRunsUseCase {
  constructor(
    private readonly db: DataSource,
    private readonly catalog: CatalogReviewFacade,
    @Inject(DATABASE_TRANSACTION_SCOPES) private readonly scopes: DatabaseTransactionScopes,
  ) {}

  async execute(input: { projectId: number; caseId: number; queue: ReviewQueue; query: ReviewQueryDto }) {
    const { projectId, caseId, queue, query } = input;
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

  private runs(em: Pick<DataSource, 'query'>, projectId: number, caseId: number, queue: ReviewQueue, page: number, limit: number): Promise<ReviewRun[]> {
    const membership = (queue === 'stale' ? AUTOMATED_REVIEW_MEMBERSHIP : MEASURED_REVIEW_MEMBERSHIP)
      .replaceAll('tc.id', '$1').replaceAll('tc."projectId"', '$2');
    return em.query(`SELECT ${reviewRunColumns('$1')}
      ${membership} ORDER BY lower(run.name), run.id LIMIT $3 OFFSET $4`, [caseId, projectId, limit, (page - 1) * limit]);
  }
}
