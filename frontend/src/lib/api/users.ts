import { api } from './client';
import type { ApiResponse } from '@/types';

export interface AppUser {
  id: number;
  auth0Sub: string;
  email: string;
  name: string;
  picture?: string;
  isSuperAdmin: boolean;
  createdAt: string;
}

export interface ProjectRole {
  id: number;
  name: string;
  description?: string;
  scopes: string[];
  isSystem: boolean;
  createdAt: string;
}

export interface ProjectMember {
  id: number;
  projectId: number;
  userId: number;
  roles: ProjectRole[];
  createdAt: string;
  user: AppUser;
}

export const usersApi = {
  sync: (data: { sub: string; email: string; name: string; picture?: string }) =>
    api.post<ApiResponse<AppUser>>('/users/sync', data),

  listUsers: () =>
    api.get<ApiResponse<AppUser[]>>('/users'),

  updateSuperAdmin: (id: number, isSuperAdmin: boolean) =>
    api.patch<ApiResponse<AppUser>>(`/users/${id}/super-admin`, { isSuperAdmin }),

  getMyProjectRoles: (projectId: number) =>
    api.get<ApiResponse<ProjectRole[]>>(`/projects/${projectId}/members/me`),

  getProjectMembers: (projectId: number) =>
    api.get<ApiResponse<ProjectMember[]>>(`/projects/${projectId}/members`),

  addProjectMember: (projectId: number, data: { userId: number; roleIds: number[] }) =>
    api.post<ApiResponse<ProjectMember>>(`/projects/${projectId}/members`, data),

  updateMemberRoles: (projectId: number, userId: number, roleIds: number[]) =>
    api.patch<ApiResponse<ProjectMember>>(`/projects/${projectId}/members/${userId}`, { roleIds }),

  removeMember: (projectId: number, userId: number) =>
    api.delete<void>(`/projects/${projectId}/members/${userId}`),
};
