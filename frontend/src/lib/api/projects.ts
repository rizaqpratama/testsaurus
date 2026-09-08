import { api } from './client';
import type { AutomationFailureRate, AutomationReportingTestRun, Project, ApiResponse, Folder, ProjectStats } from '@/types';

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
};
