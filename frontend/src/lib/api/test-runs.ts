import { api, getAuthHeaders } from './client';
import type {
  TestRun,
  TestRunItem,
  TestRunArtifact,
  TestRunStatus,
  ExecutionStatus,
  ApiResponse,
} from '@/types';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export interface PaginatedResponse<T> {
  data: T[];
  meta: { timestamp: string; page: number; limit: number; total: number; pages: number };
}

export interface TestRunFilters {
  page?: number;
  limit?: number;
  q?: string;
  testSuiteId?: number;
  status?: string;
  executionMode?: 'manual' | 'automated';
  branch?: string;
  from?: string;
  to?: string;
}

export const testRunsApi = {
  list: (projectId: number, filters?: TestRunFilters) => {
    const params = new URLSearchParams();
    if (filters) {
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== '') {
          params.set(key, String(value));
        }
      }
    }
    const qs = params.toString();
    return api.get<PaginatedResponse<TestRun>>(
      `/projects/${projectId}/test-runs${qs ? `?${qs}` : ''}`,
    );
  },

  listByTestCase: (testCaseId: number) =>
    api.get<ApiResponse<{ id: number; name: string; status: string; executionStatus: string; createdAt: string }[]>>(
      `/test-cases/${testCaseId}/test-runs`,
    ),

  get: (id: number) =>
    api.get<ApiResponse<TestRun>>(`/test-runs/${id}`),

  create: (
    projectId: number,
    data: {
      name: string;
      description?: string;
      testCaseIds: number[];
      testSuiteId?: number;
      testSuiteWorkflowId?: number;
      testSuiteBambooPlanId?: number;
      executionMode?: 'manual' | 'automated';
      scope?: 'full' | 'subset';
      scopeFilter?: Record<string, unknown>;
      branch?: string;
      commit?: string;
    },
  ) => api.post<ApiResponse<TestRun>>(`/projects/${projectId}/test-runs`, data),

  update: (
    id: number,
    data: { name?: string; description?: string; status?: TestRunStatus },
  ) => api.patch<ApiResponse<TestRun>>(`/test-runs/${id}`, data),

  remove: (id: number) => api.delete<void>(`/test-runs/${id}`),

  dispatchGithub: (id: number) => api.post<ApiResponse<TestRun>>(`/test-runs/${id}/github/dispatch`, {}),

  syncSnapshots: (id: number, mode: 'all' | 'not_executed_only') =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/sync-snapshots`, { mode }),

  updateItem: (
    runId: number,
    id: number,
    data: { executionStatus?: ExecutionStatus; assignedTo?: string; notes?: string; stepStatuses?: string },
  ) =>
    api.patch<
      ApiResponse<{
        item: TestRunItem;
        run: {
          id: number;
          status: TestRunStatus;
          startedAt: string | null;
          finishedAt: string | null;
          summary: {
            total: number;
            executed: number;
            byExecutionStatus: Record<string, number>;
          };
        };
      }>
    >(`/runs/${runId}/items/${id}`, data),

  addItems: (id: number, testCaseIds: number[]) =>
    api.post<ApiResponse<TestRunItem[]>>(`/test-runs/${id}/items`, { testCaseIds }),

  removeItem: (itemId: number) => api.delete<void>(`/test-run-items/${itemId}`),

  uploadArtifact: async (itemId: number, file: File, stepIndex?: number): Promise<ApiResponse<TestRunArtifact>> => {
    const formData = new FormData();
    formData.append('file', file);
    if (stepIndex !== undefined) formData.append('stepIndex', String(stepIndex));
    const res = await fetch(`${BASE_URL}/test-run-items/${itemId}/artifacts`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(json?.error?.message || `Upload failed with status ${res.status}`);
    }
    return res.json();
  },

  deleteArtifact: (id: number) => api.delete<void>(`/test-run-artifacts/${id}`),

  postJiraComment: (
    itemId: number,
    data: { ticketId: string; commentBody?: string },
  ) => api.post<ApiResponse<TestRunItem>>(`/test-run-items/${itemId}/jira-comment`, data),
};
