import { api } from './client';
import type { Project, ApiResponse, PaginatedResponse, Folder, ProjectStats } from '@/types';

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
};
