import { api } from './client';
import type { TestSuite, ApiResponse } from '@/types';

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
};
