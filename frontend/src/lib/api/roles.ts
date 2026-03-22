import { api } from './client';
import type { ApiResponse } from '@/types';
import type { ProjectRole } from './users';

export const rolesApi = {
  list: () =>
    api.get<ApiResponse<ProjectRole[]>>('/roles'),

  create: (data: { name: string; description?: string; scopes: string[] }) =>
    api.post<ApiResponse<ProjectRole>>('/roles', data),

  update: (id: number, data: Partial<{ name: string; description: string; scopes: string[] }>) =>
    api.patch<ApiResponse<ProjectRole>>(`/roles/${id}`, data),

  remove: (id: number) =>
    api.delete<void>(`/roles/${id}`),
};
