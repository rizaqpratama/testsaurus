import { Injectable } from '@nestjs/common';
import type { ReviewCaseResponse } from '@testsaurus/shared';
import { ReviewCases } from '../../domain/review/review-cases';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';

@Injectable()
export class ListTestRunReviewCasesUseCase {
  constructor(private readonly cases: ReviewCases) {}

  execute(input: { projectId: number; runId: number; query: ReviewQueryDto }): Promise<ReviewCaseResponse> {
    return this.cases.list(input.projectId, 'stale', input.query, input.runId);
  }
}
