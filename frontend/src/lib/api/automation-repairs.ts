import type { ApiResponse, AutomationRepairJobView, AutomationRepairSettings } from '@testsaurus/shared';
import { api } from './client';

export type {
  AutomationRepairEvent,
  AutomationRepairAttemptResult,
  AutomationRepairAttemptRuntimeMetadata,
  AutomationRepairAttemptView,
  AutomationRepairClassification,
  AutomationRepairFailureSnapshot,
  AutomationRepairJobStatus,
  AutomationRepairJobView,
  AutomationRepairPhase,
  AutomationRepairPublicationStatus,
  AutomationRepairResult,
  AutomationRepairSettings,
  AutomationRepairSourceMode,
} from '@testsaurus/shared';

// Preserve the existing frontend name while the shared package owns the API contract.
export type AutomationRepairJob = AutomationRepairJobView;
export type AutomationRepairStatus = AutomationRepairJobView['status'];

export const automationRepairsApi = {
  context: (runId: number) => api.get<ApiResponse<{ context: import('@testsaurus/shared').RepairContext | null; limitations: string[] }>>(`/test-runs/${runId}/repair-context`),
  saveContext: (runId: number, data: { label: string; applicability: string; documentIds: number[] }) => api.put<ApiResponse<{ context: import('@testsaurus/shared').RepairContext; limitations: string[] }>>(`/test-runs/${runId}/repair-context`, data),
  review: (runId: number, jobId: number, data: { attemptNumber: number; patchDigest: string; publicationCommit?: string; verdict: import('@testsaurus/shared').RepairReviewVerdict; explanation: string; itemIds: number[]; validation: 'not_run' | 'passed' | 'failed'; validationNote: string }) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/reviews`, data),
  clarify: (runId: number, jobId: number, data: { attemptNumber: number; itemIds: number[]; expectedBehavior: string; basis: string; saveForReuse: boolean }) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/clarifications`, data),
  revise: (runId: number, jobId: number, reviewId: number) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/revise`, { reviewId }),
  followUp: (runId: number, jobId: number, itemIds: number[]) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/follow-up`, { itemIds }),
  settings: (projectId: number) => api.get<ApiResponse<AutomationRepairSettings>>(`/projects/${projectId}/automation-repair-settings`),
  updateSettings: (projectId: number, data: Pick<AutomationRepairSettings, 'baseBranch' | 'sourceMode' | 'autoPublishDraft'> & Pick<Partial<AutomationRepairSettings>, 'queueMode' | 'dailyTime' | 'timeZone'> & { publisherToken?: string; clearPublisherToken?: boolean }) =>
    api.put<ApiResponse<AutomationRepairSettings>>(`/projects/${projectId}/automation-repair-settings`, data),
  publish: (runId: number, jobId: number) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/publish`, {}),
  retry: (runId: number, jobId: number) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/retry`, {}),
  list: (runId: number, executionId: number) =>
    api.get<ApiResponse<AutomationRepairJob[]>>(`/test-runs/${runId}/automation-repairs?executionId=${executionId}`),

  create: (runId: number, data: { executionId: number; itemIds: number[]; sourceMode?: 'latest_branch' | 'execution_commit'; baseBranch?: string }) =>
    api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs`, data),

  get: (runId: number, jobId: number) =>
    api.get<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}`),
};
