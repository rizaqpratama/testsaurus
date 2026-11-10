import { Injectable } from '@nestjs/common';
import type { ReviewPromotionResponse } from '@testsaurus/shared';
import type { AuditActor } from '../../../identity/public/audit-record';
import { ReviewPromotion } from '../../domain/review/review-promotion';

@Injectable()
export class PromoteTestRunReviewCasesUseCase {
  constructor(private readonly promotion: ReviewPromotion) {}

  execute(input: { projectId: number; runId: number; ids: number[]; actor: AuditActor }): Promise<ReviewPromotionResponse> {
    return this.promotion.promote(input.projectId, input.ids, input.actor, input.runId);
  }
}
