import { api } from './client';
import type { Folder, ApiResponse } from '@/types';

export const foldersApi = {
  getTree: (projectId: number) =>
    api.get<ApiResponse<Folder[]>>(`/projects/${projectId}/folders`),
  get: (projectId: number, id: number) =>
    api.get<ApiResponse<Folder>>(`/projects/${projectId}/folders/${id}`),
  create: (projectId: number, data: { name: string; parentId?: number; position?: number }) =>
    api.post<ApiResponse<Folder>>(`/projects/${projectId}/folders`, data),
  update: (projectId: number, id: number, data: Partial<{ name: string; parentId: number; position: number; description: string; background: string }>) =>
    api.patch<ApiResponse<Folder>>(`/projects/${projectId}/folders/${id}`, data),
  delete: (projectId: number, id: number) =>
    api.delete<void>(`/projects/${projectId}/folders/${id}`),
};
