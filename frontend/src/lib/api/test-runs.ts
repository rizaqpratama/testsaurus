import { api, getAuthHeaders } from './client';
import type {
  TestRun,
  TestRunItem,
  TestRunArtifact,
  TestRunStatus,
  ExecutionStatus,
  StepStatus,
  ApiResponse,
} from '@/types';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const testRunsApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<TestRun[]>>(`/projects/${projectId}/test-runs`),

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

  updateItem: (
    id: number,
    data: { executionStatus?: ExecutionStatus; assignedTo?: string; notes?: string; stepStatuses?: string },
  ) => api.patch<ApiResponse<TestRunItem>>(`/test-run-items/${id}`, data),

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
