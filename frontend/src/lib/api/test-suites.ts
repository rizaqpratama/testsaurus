import { api } from './client';
import type { TestSuite, ApiResponse } from '@/types';

export type GithubSuiteValidationResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  resolved: {
    installationId: string;
    repoOwner: string;
    repoName: string;
    repoUrl: string;
    defaultBranch: string;
    workflowFile: string;
  } | null;
};

export const testSuitesApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<TestSuite[]>>(`/projects/${projectId}/test-suites`),
  get: (projectId: number, id: number) =>
    api.get<ApiResponse<TestSuite>>(`/projects/${projectId}/test-suites/${id}`),
  create: (projectId: number, data: {
    name: string;
    description?: string;
    position?: number;
    githubInstallationId?: string;
    githubRepoUrl?: string;
    githubRepoOwner?: string;
    githubRepoName?: string;
    defaultBranch?: string;
    workflowFile?: string;
    bambooPlanUrl?: string;
    bambooBuildUrl?: string;
    bitbucketUrl?: string;
  }) =>
    api.post<ApiResponse<TestSuite>>(`/projects/${projectId}/test-suites`, data),
  update: (projectId: number, id: number, data: Partial<{
    name: string;
    description: string;
    position: number;
    githubInstallationId: string;
    githubRepoUrl: string;
    githubRepoOwner: string;
    githubRepoName: string;
    defaultBranch: string;
    workflowFile: string;
    bambooPlanUrl: string;
    bambooBuildUrl: string;
    bitbucketUrl: string;
  }>) =>
    api.patch<ApiResponse<TestSuite>>(`/projects/${projectId}/test-suites/${id}`, data),
  delete: (projectId: number, id: number) =>
    api.delete<void>(`/projects/${projectId}/test-suites/${id}`),

  startGithubConnect: (projectId: number, id: number) =>
    api.post<ApiResponse<{ state: string; authorizeUrl: string }>>(
      `/projects/${projectId}/test-suites/${id}/github/connect/start`,
      {},
    ),

  completeGithubConnect: (
    projectId: number,
    id: number,
    data: {
      state: string;
      installationId: string;
      githubRepoOwner?: string;
      githubRepoName?: string;
      githubRepoUrl?: string;
      defaultBranch?: string;
      workflowFile?: string;
    },
  ) =>
    api.post<ApiResponse<TestSuite>>(`/projects/${projectId}/test-suites/${id}/github/connect/complete`, data),

  validateGithubConfig: (
    projectId: number,
    id: number,
    data: {
      githubInstallationId?: string;
      githubRepoOwner?: string;
      githubRepoName?: string;
      githubRepoUrl?: string;
      defaultBranch?: string;
      workflowFile?: string;
    },
  ) => api.post<ApiResponse<GithubSuiteValidationResult>>(`/projects/${projectId}/test-suites/${id}/github/validate`, data),

  disconnectGithub: (projectId: number, id: number) =>
    api.post<ApiResponse<TestSuite>>(`/projects/${projectId}/test-suites/${id}/github/disconnect`, {}),
};
