import { BadRequestException } from '@nestjs/common';
import type { ReviewQueue } from '@testsaurus/shared';
import { Scope } from '../../../identity/public/scopes';

/** Every review read needs both read scopes; promotion additionally needs case-write. */
export const REVIEW_READ_SCOPES = [Scope.READ_TEST_CASES, Scope.READ_TEST_RUNS];

/** The queue named in a review-anomaly URL; anything else is rejected before any query runs. */
export function parseReviewQueue(value: string): ReviewQueue {
  if (value !== 'stale' && value !== 'multiple-measured-runs') throw new BadRequestException('Unknown review queue');
  return value;
}
