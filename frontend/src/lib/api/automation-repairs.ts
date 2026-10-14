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
