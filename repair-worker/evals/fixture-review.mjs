import { createHash } from 'node:crypto';

export function fixtureReviewHash(fixture) {
  const { qaReview, ...content } = fixture;
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

export function hasCurrentQaReview(fixture) {
  const review = fixture.qaReview;
  return (
    typeof review?.reviewer === 'string' &&
    Boolean(review.reviewer.trim()) &&
    Number.isFinite(Date.parse(review.reviewedAt)) &&
    review.contentHash === fixtureReviewHash(fixture)
  );
}
