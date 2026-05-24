import { api } from './client';
import type { ApiResponse, WorkflowRunResult, WorkflowType } from '@/types';

export type WorkflowEntrypoint = 'chat' | `page:${string}`;

export interface RunWorkflowBody<TInput = Record<string, unknown>> {
  workflowType: WorkflowType;
  entrypoint: WorkflowEntrypoint;
  projectId: number;
  input: TInput;
  idempotencyKey?: string;
  sessionId?: number;
}

export const workflowsApi = {
  run: <TInput extends Record<string, unknown>, TResult extends Record<string, unknown>>(
    body: RunWorkflowBody<TInput>,
  ) => api.post<ApiResponse<WorkflowRunResult<TResult>>>('/workflows/run', body),
};
