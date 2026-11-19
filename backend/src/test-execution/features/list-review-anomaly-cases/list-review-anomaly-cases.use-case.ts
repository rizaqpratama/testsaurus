import { Injectable } from '@nestjs/common';
import type { ReviewCaseResponse, ReviewQueue } from '@testsaurus/shared';
import { ReviewCases } from '../../domain/review/review-cases';
import { ReviewQueryDto } from '../../domain/review/review-query.dto';

@Injectable()
export class ListReviewAnomalyCasesUseCase {
  constructor(private readonly cases: ReviewCases) {}

  execute(input: { projectId: number; queue: ReviewQueue; query: ReviewQueryDto }): Promise<ReviewCaseResponse> {
    return this.cases.list(input.projectId, input.queue, input.query);
  }
}
