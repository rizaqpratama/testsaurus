import type { TestRunMembership } from '@testsaurus/shared';
import { api, buildQueryString } from './client';
import type {
  TestRun,
  TestRunItem,
  TestRunArtifact,
  TestRunExecution,
  TestRunStatus,
  ExecutionStatus,
  StepStatus,
  ApiResponse,
  PaginatedResponse,
  TestRunAutomationConfiguration,
  TestRunAutomationAssignmentsResult,
  TestRunCandidate,
  TestRunCandidatesForTestCases,
  TestCaseSelection,
  ExecutionLayout,
  UpdateTestRunAutomationConfigurationPayload,
  BranchSummary,
  GithubDispatchSchedule,
  GithubDispatchScheduleExecution,
  UpsertGithubDispatchSchedulePayload,
  UpdateGithubDispatchSchedulePayload,
} from '@/types';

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
  membership?: TestRunMembership;
}

export const testRunsApi = {
  list: (projectId: number, filters?: TestRunFilters) => {
    const qs = filters ? buildQueryString(filters as Record<string, unknown>) : '';
    return api.get<PaginatedResponse<TestRun>>(
      `/projects/${projectId}/test-runs${qs}`,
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
      outlineSelections?: TestCaseSelection[];
      testSuiteId?: number;
      testSuiteWorkflowId?: number;
      executionLayout?: ExecutionLayout | null;
      executionMode?: 'manual' | 'automated';
      scope?: 'full' | 'subset';
      scopeFilter?: Record<string, unknown>;
      branch?: string;
      commit?: string;
    },
  ) => api.post<ApiResponse<TestRun>>(`/projects/${projectId}/test-runs`, data),

  update: (
    id: number,
    data: { name?: string; description?: string | null; status?: TestRunStatus },
  ) => api.patch<ApiResponse<TestRun>>(`/test-runs/${id}`, data),

  getAutomationConfiguration: (id: number) =>
    api.get<ApiResponse<TestRunAutomationConfiguration>>(`/test-runs/${id}/automation-configuration`),

  addAutomationAssignments: (
    id: number,
    data: {
      jobId: string;
      refs: Array<{ testCaseId: number; rowIndexes?: number[] }>;
      expectedVersion?: number;
      skipExisting?: boolean;
    },
  ) =>
    api.post<ApiResponse<TestRunAutomationAssignmentsResult>>(`/test-runs/${id}/automation-configuration/assignments`, data),

  listCandidatesForTestCase: (testCaseId: number) =>
    api.get<ApiResponse<TestRunCandidate[]>>(`/test-cases/${testCaseId}/test-run-candidates`),

  listCandidatesForTestCases: (projectId: number, testCaseIds: number[]) =>
    api.post<ApiResponse<TestRunCandidatesForTestCases>>(`/projects/${projectId}/test-run-candidates`, { testCaseIds }),

  updateAutomationConfiguration: (id: number, data: UpdateTestRunAutomationConfigurationPayload) =>
    api.patch<ApiResponse<TestRunAutomationConfiguration>>(`/test-runs/${id}/automation-configuration`, data),

  listAutomationConfigurationBranches: (id: number, workflowId: number) =>
    api.get<ApiResponse<BranchSummary[]>>(
      `/test-runs/${id}/automation-configuration/branches?workflowId=${encodeURIComponent(workflowId)}`,
    ),

  remove: (id: number) => api.delete<void>(`/test-runs/${id}`),

  // Always dispatches as a new execution of the run — no execution to target.
  dispatchGithub: (id: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/github/dispatch`, {}),
  // Retries only failures in the current execution via GitHub failed-jobs rerun.
  rerunGithub: (id: number, executionId?: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/github/rerun`, executionId ? { executionId } : {}),
  stopGithub: (id: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/github/stop`, {}),
  syncGithub: (id: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/github/sync`, {}),

  getGithubDispatchSchedule: (id: number) =>
    api.get<ApiResponse<GithubDispatchSchedule>>(`/test-runs/${id}/github/schedule`),

  upsertGithubDispatchSchedule: (id: number, data: UpsertGithubDispatchSchedulePayload) =>
    api.put<ApiResponse<GithubDispatchSchedule>>(`/test-runs/${id}/github/schedule`, data),

  updateGithubDispatchSchedule: (id: number, data: UpdateGithubDispatchSchedulePayload) =>
    api.patch<ApiResponse<GithubDispatchSchedule>>(`/test-runs/${id}/github/schedule`, data),

  deleteGithubDispatchSchedule: (id: number) =>
    api.delete<void>(`/test-runs/${id}/github/schedule`),

  triggerGithubDispatchSchedule: (id: number) =>
    api.post<ApiResponse<GithubDispatchScheduleExecution>>(`/test-runs/${id}/github/schedule/trigger`, {}),

  listGithubDispatchScheduleExecutions: (id: number) =>
    api.get<ApiResponse<GithubDispatchScheduleExecution[]>>(`/test-runs/${id}/github/schedule/executions`),

  startExecution: (id: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/executions`, {}),

  listExecutions: (id: number, params?: { page?: number; limit?: number; index?: number }) => {
    const qs = params ? buildQueryString(params as Record<string, unknown>) : '';
    return api.get<PaginatedResponse<TestRunExecution>>(`/test-runs/${id}/executions${qs}`);
  },

  getExecution: (id: number, executionId: number) =>
    api.get<ApiResponse<TestRunExecution & { items: TestRunItem[] }>>(
      `/test-runs/${id}/executions/${executionId}`,
    ),

  syncSnapshots: (id: number, mode: 'all' | 'not_executed_only', executionId?: number) =>
    api.post<ApiResponse<TestRun>>(`/test-runs/${id}/sync-snapshots`, executionId ? { mode, executionId } : { mode }),

  updateItem: (
    runId: number,
    id: number,
    data: {
      executionStatus?: ExecutionStatus;
      assignedTo?: string;
      notes?: string;
      stepStatuses?: StepStatus[];
    },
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
        execution?: {
          id: number;
          executionIndex: number;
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

  addItems: (id: number, testCaseIds: number[], executionId?: number) =>
    api.post<ApiResponse<TestRunItem[]>>(
      `/test-runs/${id}/items`,
      executionId ? { testCaseIds, executionId } : { testCaseIds },
    ),

  addOutlineExecutionItem: (runId: number, executionId: number, rowRef: string) =>
    api.post<{ data: { itemId: number } }>(
      `/test-runs/${runId}/executions/${executionId}/outline-items`,
      { rowRef },
    ),

  removeOutlineExecutionItem: (runId: number, executionId: number, itemId: number) =>
    api.delete<void>(`/test-runs/${runId}/executions/${executionId}/outline-items/${itemId}`),

  removeItem: (itemId: number) => api.delete<void>(`/test-run-items/${itemId}`),

  uploadArtifact: async (itemId: number, file: File, stepIndex?: number): Promise<ApiResponse<TestRunArtifact>> => {
    const formData = new FormData();
    formData.append('file', file);
    if (stepIndex !== undefined) formData.append('stepIndex', String(stepIndex));
    return api.upload<ApiResponse<TestRunArtifact>>(`/test-run-items/${itemId}/artifacts`, formData);
  },

  deleteArtifact: (id: number) => api.delete<void>(`/test-run-artifacts/${id}`),

  postJiraComment: (
    itemId: number,
    data: { ticketId: string; commentBody?: string },
  ) => api.post<ApiResponse<TestRunItem>>(`/test-run-items/${itemId}/jira-comment`, data),
};
