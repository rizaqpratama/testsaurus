import type { ApiResponse, AutomationRepairJobView, AutomationRepairSettings, InvestigationOverview } from '@testsaurus/shared';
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
  overview:(projectId:number,mode:'live'|'snapshot',date:string,page=1)=>api.get<ApiResponse<InvestigationOverview>>(`/projects/${projectId}/automation-repair-overview?${new URLSearchParams({mode,date,page:String(page)})}`),
  settings: (projectId: number) => api.get<ApiResponse<AutomationRepairSettings>>(`/projects/${projectId}/automation-repair-settings`),
  updateSettings: (projectId: number, data: Pick<AutomationRepairSettings, 'baseBranch' | 'sourceMode'>) =>
    api.put<ApiResponse<AutomationRepairSettings>>(`/projects/${projectId}/automation-repair-settings`, data),
  publish: (runId: number, jobId: number) => api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}/publish`, {}),
  list: (runId: number, executionId: number) =>
    api.get<ApiResponse<AutomationRepairJob[]>>(`/test-runs/${runId}/automation-repairs?executionId=${executionId}`),

  create: (runId: number, data: { executionId: number; sourceMode?: 'latest_branch' | 'execution_commit'; baseBranch?: string }) =>
    api.post<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs`, data),

  get: (runId: number, jobId: number, offset = 0) =>
    api.get<ApiResponse<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}?offset=${offset}`),
};
