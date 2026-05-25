import { api } from './client';
import type { ApiResponse, WorkflowRunReplayMetadata, WorkflowRunResult, WorkflowType } from '@/types';

export type WorkflowEntrypoint = 'chat' | `page:${string}`;

export interface RunWorkflowBody<TInput = Record<string, unknown>> {
  workflowType: WorkflowType;
  entrypoint: WorkflowEntrypoint;
  projectId: number;
  input: TInput;
  idempotencyKey?: string;
  sessionId?: number;
}

export interface WorkflowGraphSummary {
  workflowType: WorkflowType;
  riskLevel: 'safe' | 'risky' | 'side_effect';
  entrypoints: string[];
  defaultPromptBlocks: string[];
  versionLabel: string;
  updatedAt: string;
}

export interface WorkflowGraphDetail {
  definition: Record<string, unknown>;
  nodes: Array<Record<string, unknown>>;
  edges: Array<Record<string, unknown>>;
  bindings: Array<Record<string, unknown>>;
}

export const workflowsApi = {
  run: <TInput extends Record<string, unknown>, TResult extends Record<string, unknown>>(
    body: RunWorkflowBody<TInput>,
  ) => api.post<ApiResponse<WorkflowRunResult<TResult>>>('/workflows/run', body),
  listGraphs: () => api.get<ApiResponse<WorkflowGraphSummary[]>>('/workflows/graphs'),
  getGraph: (workflowType: WorkflowType) => api.get<ApiResponse<WorkflowGraphDetail | null>>(`/workflows/graphs/${workflowType}`),
  getRunReplayMetadata: (runId: number) =>
    api.get<ApiResponse<WorkflowRunReplayMetadata>>(`/workflows/runs/${runId}/replay-metadata`),
};
