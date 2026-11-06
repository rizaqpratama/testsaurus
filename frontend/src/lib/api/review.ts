import { api, buildQueryString } from './client';
import type { ApiResponse, PaginatedResponse, ReviewCaseResponse, ReviewInvalidGherkinResponse, ReviewPromotionResponse, ReviewQuery, ReviewQueue, ReviewRun } from '@/types';

export const reviewApi = {
  list: (projectId: number, queue: ReviewQueue, query: ReviewQuery, signal?: AbortSignal) =>
    api.get<ReviewCaseResponse>(`/projects/${projectId}/review-anomaly/${queue}${buildQueryString({ ...query })}`, { signal }),
  run: (projectId: number, runId: number, query: ReviewQuery, signal?: AbortSignal) =>
    api.get<ReviewCaseResponse>(`/projects/${projectId}/test-runs/${runId}/review${buildQueryString({ ...query })}`, { signal }),
  runInvalidGherkin: (projectId: number, runId: number, query: ReviewQuery, signal?: AbortSignal) =>
    api.get<ReviewInvalidGherkinResponse>(`/projects/${projectId}/test-runs/${runId}/review/invalid-gherkin${buildQueryString({ ...query })}`, { signal }),
  runs: (projectId: number, queue: ReviewQueue, caseId: number, page: number, signal?: AbortSignal) =>
    api.get<PaginatedResponse<ReviewRun>>(`/projects/${projectId}/review-anomaly/${queue}/cases/${caseId}/runs${buildQueryString({ page, limit: 100 })}`, { signal }),
  promote: (projectId: number, ids: number[]) =>
    api.post<ApiResponse<ReviewPromotionResponse>>(`/projects/${projectId}/review-anomaly/stale/promote`, { ids }),
  promoteRun: (projectId: number, runId: number, ids: number[]) =>
    api.post<ApiResponse<ReviewPromotionResponse>>(`/projects/${projectId}/test-runs/${runId}/review/promote`, { ids }),
};
