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

export interface UserMe {
  id: number;
  email: string;
  name: string;
  hasJiraToken: boolean;
  hasBambooToken: boolean;
  jiraBaseUrl: string | null;
  hasConfluenceToken: boolean;
  confluenceBaseUrl: string | null;
  confluenceEmail: string | null;
  hasCucumberCredentials: boolean;
  hasGithubToken: boolean;
}

export interface ApiKey {
  id: number;
  keyPrefix: string;
  name: string;
  scopes: string[];
  projectIds: number[] | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export const usersApi = {
  sync: (data: { email: string; name: string; picture?: string }) =>
    api.post<ApiResponse<AppUser>>('/users/sync', data),

  getMe: () =>
    api.get<ApiResponse<UserMe>>('/users/me'),

  getMyEffectiveScopes: () =>
    api.get<ApiResponse<string[]>>('/users/me/scopes'),

  updateJiraSettings: (data: { jiraToken?: string | null; jiraBaseUrl?: string | null }) =>
    api.patch<ApiResponse<{ hasJiraToken: boolean; jiraBaseUrl: string | null }>>('/users/me/jira-settings', data),

  updateBambooSettings: (data: { bambooToken?: string | null }) =>
    api.patch<ApiResponse<{ hasBambooToken: boolean }>>('/users/me/bamboo-settings', data),

  updateConfluenceSettings: (data: { confluenceToken?: string | null; confluenceBaseUrl?: string | null; confluenceEmail?: string | null }) =>
    api.patch<ApiResponse<{ hasConfluenceToken: boolean; confluenceBaseUrl: string | null; confluenceEmail: string | null }>>('/users/me/confluence-settings', data),

  updateCucumberSettings: (data: { cucumberAccessToken?: string | null; cucumberClientId?: string | null; cucumberUid?: string | null }) =>
    api.patch<ApiResponse<{ hasCucumberCredentials: boolean }>>('/users/me/cucumber-settings', data),

  updateGithubSettings: (data: { githubToken?: string | null }) =>
    api.patch<ApiResponse<{ hasGithubToken: boolean }>>('/users/me/github-settings', data),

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

  createApiKey: (data: {
    name: string;
    scopes?: string[];
    projectIds?: number[];
    expiresInDays?: number;
  }) =>
    api.post<ApiResponse<{ key: ApiKey; plainKey: string }>>('/users/me/api-keys', data),

  listApiKeys: () =>
    api.get<ApiResponse<ApiKey[]>>('/users/me/api-keys'),

  revokeApiKey: (id: number) =>
    api.delete<void>(`/users/me/api-keys/${id}`),
};
