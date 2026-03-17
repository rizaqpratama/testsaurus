import { api } from './client';
import type { Tag, ApiResponse } from '@/types';

export const tagsApi = {
  listByProject: (projectId: number) =>
    api.get<ApiResponse<Tag[]>>(`/projects/${projectId}/tags`),
  create: (projectId: number, data: { name: string; color?: string }) =>
    api.post<ApiResponse<Tag>>(`/projects/${projectId}/tags`, data),
  update: (id: number, data: Partial<{ name: string; color: string }>) =>
    api.patch<ApiResponse<Tag>>(`/tags/${id}`, data),
  delete: (id: number) => api.delete<void>(`/tags/${id}`),
};
