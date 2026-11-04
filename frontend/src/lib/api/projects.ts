import { api } from './client';
import type {
  AutomationFailureRate,
  AutomationReportingTestRun,
  Project,
  ApiResponse,
  Folder,
  ProjectStats,
} from '@/types';
import type {
  ErrorRateHistory,
  ErrorRateContributors,
  ErrorRateRuns,
  ErrorRateBuildExclusion,
  ProjectGoogleChatNotificationConfig,
  ReplaceProjectGoogleChatNotificationTestRunsPayload,
  UpsertProjectGoogleChatNotificationPayload,
} from '@testsaurus/shared';

export const projectsApi = {
  getErrorRateExclusions: (projectId: number, testRunId?: number, signal?: AbortSignal) =>
    api.get<ApiResponse<ErrorRateBuildExclusion[]>>(`/projects/${projectId}/automation-failure-rate/build-exclusions${testRunId === undefined ? '' : `/${testRunId}`}`, { signal }),
  updateErrorRateExclusion: (projectId: number, executionId: number, excluded: boolean, reason: string) =>
    api.put<ApiResponse<ErrorRateBuildExclusion>>(`/projects/${projectId}/automation-failure-rate/build-exclusions/${executionId}`, { excluded, reason }),
  getErrorRateHistory: (projectId: number, from: string, to: string, signal?: AbortSignal) => api.get<ApiResponse<ErrorRateHistory>>(`/projects/${projectId}/automation-failure-rate/history?${new URLSearchParams({from,to})}`, {signal}),
  getErrorRateRuns: (projectId: number, snapshotId: number, signal?: AbortSignal) =>
    api.get<ApiResponse<ErrorRateRuns>>(`/projects/${projectId}/automation-failure-rate/snapshots/${snapshotId}/runs`, { signal }),
  getErrorRateContributors: (projectId: number, snapshotId: number, page = 1, signal?: AbortSignal, testRunId?: number) => {
    const query = new URLSearchParams({ page: String(page), limit: '20' });
    if (testRunId !== undefined) query.set('testRunId', String(testRunId));
    return api.get<ApiResponse<ErrorRateContributors>>(`/projects/${projectId}/automation-failure-rate/snapshots/${snapshotId}/contributors?${query}`, { signal });
  },

  list: () => api.get<ApiResponse<Project[]>>('/projects'),
  get: (id: number) => api.get<ApiResponse<Project>>(`/projects/${id}`),
  create: (data: Partial<Project>) =>
    api.post<ApiResponse<Project>>('/projects', data),
  update: (id: number, data: Partial<Project>) =>
    api.patch<ApiResponse<Project>>(`/projects/${id}`, data),
  delete: (id: number) => api.delete<void>(`/projects/${id}`),

  getFolders: (projectId: number) =>
    api.get<ApiResponse<Folder[]>>(`/projects/${projectId}/folders`),

  getStats: (projectId: number) =>
    api.get<ApiResponse<ProjectStats>>(`/projects/${projectId}/stats`),

  getAutomationReportingRuns: (projectId: number) =>
    api.get<ApiResponse<AutomationReportingTestRun[]>>(`/projects/${projectId}/dashboard-automation-test-runs`),
  saveAutomationReportingRuns: (projectId: number, testRunIds: number[]) =>
    api.put<ApiResponse<AutomationReportingTestRun[]>>(`/projects/${projectId}/dashboard-automation-test-runs`, { testRunIds }),
  updateAutomationReportingRuns: (projectId: number, addTestRunIds: number[], removeTestRunIds: number[]) =>
    api.patch<ApiResponse<AutomationReportingTestRun[]>>(`/projects/${projectId}/dashboard-automation-test-runs`, { addTestRunIds, removeTestRunIds }),
  getAutomationFailureRate: (projectId: number) =>
    api.get<ApiResponse<AutomationFailureRate>>(`/projects/${projectId}/automation-failure-rate`),

  getGoogleChatNotifications: (projectId: number) =>
    api.get<ApiResponse<ProjectGoogleChatNotificationConfig>>(`/projects/${projectId}/google-chat-notifications`),
  saveGoogleChatWebhook: (projectId: number, data: UpsertProjectGoogleChatNotificationPayload) =>
    api.put<ApiResponse<ProjectGoogleChatNotificationConfig>>(`/projects/${projectId}/google-chat-notifications`, data),
  saveGoogleChatNotificationRuns: (projectId: number, data: ReplaceProjectGoogleChatNotificationTestRunsPayload) =>
    api.put<ApiResponse<ProjectGoogleChatNotificationConfig>>(`/projects/${projectId}/google-chat-notifications/test-runs`, data),
  clearGoogleChatWebhook: (projectId: number) =>
    api.delete<void>(`/projects/${projectId}/google-chat-notifications`),
  testGoogleChatNotifications: (projectId: number) =>
    api.post<void>(`/projects/${projectId}/google-chat-notifications/test`, {}),
};
