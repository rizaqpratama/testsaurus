import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fixtureReviewHash,
  hasCurrentQaReview,
} from './evals/fixture-review.mjs';

test('QA fixture approval is invalidated by changed inputs or proposed labels', () => {
  const fixture = {
    id: 'approval-fixture',
    expectedAction: 'investigate',
    sourceCode: 'assert expected',
    qaReview: null,
  };
  fixture.qaReview = {
    reviewer: 'Fixture reviewer',
    reviewedAt: '2026-10-14T00:00:00Z',
    contentHash: fixtureReviewHash(fixture),
  };
  assert.equal(hasCurrentQaReview(fixture), true);
  fixture.expectedAction = 'repair';
  assert.equal(hasCurrentQaReview(fixture), false);
});
