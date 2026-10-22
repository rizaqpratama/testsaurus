import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';
import { reviewApi } from './review';

vi.mock('./client', () => ({ api: { post: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());

describe('Review promotion API routes', () => {
  it('posts run promotion to its project/run-scoped endpoint', () => {
    reviewApi.promoteRun(1, 10, [2, 3]);
    expect(api.post).toHaveBeenCalledWith('/projects/1/test-runs/10/review/promote', { ids: [2, 3] });
  });

  it('keeps the workspace promotion endpoint unchanged', () => {
    reviewApi.promote(1, [2, 3]);
    expect(api.post).toHaveBeenCalledWith('/projects/1/review-anomaly/stale/promote', { ids: [2, 3] });
  });
});
