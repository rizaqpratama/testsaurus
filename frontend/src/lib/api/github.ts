import { api, buildQueryString } from './client';
import type { ApiResponse, BranchSummary, RepoSummary, TestDataProfileSummary, WorkflowSummary } from '@/types';
import { DEFAULT_GITHUB_BRANCH } from '@/types';

const repoCache = new Map<number, RepoSummary[]>();
const workflowCache = new Map<string, WorkflowSummary[]>();
const testDataProfileCache = new Map<string, TestDataProfileSummary[]>();

function cacheListResult<T>(cache: Map<string, T[]>, key: string, data: T[]) {
  if (data.length > 0) {
    cache.set(key, data);
  }
}

export const githubApi = {
  listRepos: async (projectId: number): Promise<ApiResponse<RepoSummary[]>> => {
    const cached = repoCache.get(projectId);
    if (cached) return { data: cached } as ApiResponse<RepoSummary[]>;
    const res = await api.get<ApiResponse<RepoSummary[]>>(`/projects/${projectId}/github/repos`);
    repoCache.set(projectId, res.data);
    return res;
  },

  listWorkflows: async (
    projectId: number,
    repoName: string,
    ref?: string | null,
  ): Promise<ApiResponse<WorkflowSummary[]>> => {
    const branchRef = ref?.trim();
    const key = branchRef
      ? `${projectId}:${repoName}:${branchRef}`
      : `${projectId}:${repoName}:default`;
    const cached = workflowCache.get(key);
    if (cached) return { data: cached } as ApiResponse<WorkflowSummary[]>;
    const qs = buildQueryString({ repoName, ...(branchRef ? { ref: branchRef } : {}) });
    const res = await api.get<ApiResponse<WorkflowSummary[]>>(`/projects/${projectId}/github/workflows${qs}`);
    cacheListResult(workflowCache, key, res.data);
    return res;
  },

  listBranches: async (projectId: number, repoName: string): Promise<ApiResponse<BranchSummary[]>> => {
    const qs = buildQueryString({ repoName });
    return api.get<ApiResponse<BranchSummary[]>>(`/projects/${projectId}/github/branches${qs}`);
  },

  listTestDataProfiles: async (
    projectId: number,
    repoName: string,
    ref?: string,
  ): Promise<ApiResponse<TestDataProfileSummary[]>> => {
    const branchRef = ref?.trim() || DEFAULT_GITHUB_BRANCH;
    const key = `${projectId}:${repoName}:${branchRef}`;
    const cached = testDataProfileCache.get(key);
    if (cached) return { data: cached } as ApiResponse<TestDataProfileSummary[]>;
    const qs = buildQueryString({ repoName, ref: branchRef });
    const res = await api.get<ApiResponse<TestDataProfileSummary[]>>(
      `/projects/${projectId}/github/test-data-profiles${qs}`,
    );
    cacheListResult(testDataProfileCache, key, res.data);
    return res;
  },

  refresh: () => {
    repoCache.clear();
    workflowCache.clear();
    testDataProfileCache.clear();
  },
};
