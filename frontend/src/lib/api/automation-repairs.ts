import { api } from './client';

export type AutomationRepairStatus = 'queued' | 'running' | 'patch_ready' | 'needs_human' | 'failed' | 'cancelled';
export type AutomationRepairPhase = 'queued' | 'preparing' | 'investigating' | 'proposing_patch' | 'finished';

export interface AutomationRepairEvent {
  id: number;
  phase: AutomationRepairPhase;
  message: string;
  createdAt: string;
}

export interface AutomationRepairJob {
  id: number;
  projectId: number;
  testRunId: number;
  executionId: number;
  sourceCommit: string;
  sourceBranch: string | null;
  repositoryOwner: string;
  repositoryName: string;
  status: AutomationRepairStatus;
  phase: AutomationRepairPhase;
  statusMessage: string | null;
  attemptCount: number;
  diagnosis: string | null;
  patchDiff?: string | null;
  result: { report: string; validation: 'not_run'; changedPaths: string[] } | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
  events?: AutomationRepairEvent[];
}

interface ApiEnvelope<T> { data: T; }

export const automationRepairsApi = {
  list: (runId: number, executionId: number) =>
    api.get<ApiEnvelope<AutomationRepairJob[]>>(`/test-runs/${runId}/automation-repairs?executionId=${executionId}`),

  create: (runId: number, data: { executionId: number; itemIds: number[] }) =>
    api.post<ApiEnvelope<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs`, data),

  get: (runId: number, jobId: number) =>
    api.get<ApiEnvelope<AutomationRepairJob>>(`/test-runs/${runId}/automation-repairs/${jobId}`),
};
