import { api } from './client';
import type { Project, ApiResponse, Folder, ProjectStats } from '@/types';

export type GithubProjectValidationResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  resolved: {
    installationId: string;
    repoOwner: string;
  } | null;
};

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

  startGithubConnect: (projectId: number) =>
    api.post<ApiResponse<{ state: string; authorizeUrl: string }>>(
      `/projects/${projectId}/github/connect/start`,
      {},
    ),

  completeGithubConnect: (
    projectId: number,
    data: { state: string; installationId: string; githubRepoOwner?: string },
  ) => api.post<ApiResponse<Project>>(`/projects/${projectId}/github/connect/complete`, data),

  disconnectGithub: (projectId: number) =>
    api.post<ApiResponse<Project>>(`/projects/${projectId}/github/disconnect`, {}),

  validateGithubConfig: (
    projectId: number,
    data: { githubInstallationId?: string; githubRepoOwner?: string },
  ) =>
    api.post<ApiResponse<GithubProjectValidationResult>>(
      `/projects/${projectId}/github/validate`,
      data,
    ),
};
