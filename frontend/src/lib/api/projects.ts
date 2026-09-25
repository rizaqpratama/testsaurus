import { api } from './client';
import type {
  AutomationDashboard,
  AutomationFailureRate,
  AutomationReportingTestRun,
  Project,
  ApiResponse,
  Folder,
  ProjectStats,
} from '@/types';
import type {
  ProjectGoogleChatNotificationConfig,
  ReplaceProjectGoogleChatNotificationTestRunsPayload,
  UpsertProjectGoogleChatNotificationPayload,
} from '@testsaurus/shared';

export const projectsApi = {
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
  getAutomationFailureRate: (projectId: number) =>
    api.get<ApiResponse<AutomationFailureRate>>(`/projects/${projectId}/automation-failure-rate`),

  getAutomationDashboard: (
    projectId: number,
    params?: {
      range?: 7 | 30 | 90;
      testSuiteId?: number;
      branch?: string;
      q?: string;
      sortBy?: 'health' | 'failureRate';
    },
  ) => {
    const search = new URLSearchParams();
    if (params?.range) search.set('range', String(params.range));
    if (params?.testSuiteId) search.set('testSuiteId', String(params.testSuiteId));
    if (params?.branch) search.set('branch', params.branch);
    if (params?.q) search.set('q', params.q);
    if (params?.sortBy) search.set('sortBy', params.sortBy);
    const query = search.toString();
    return api.get<ApiResponse<AutomationDashboard>>(
      `/projects/${projectId}/automation-dashboard${query ? `?${query}` : ''}`,
    );
  },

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
