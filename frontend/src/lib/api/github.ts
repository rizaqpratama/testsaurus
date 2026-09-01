import { api, buildQueryString } from './client';
import type { ApiResponse, BranchSummary, RepoSummary, WorkflowSummary } from '@/types';

const repoCache = new Map<number, RepoSummary[]>();
const workflowCache = new Map<string, WorkflowSummary[]>();

export const githubApi = {
  listRepos: async (projectId: number): Promise<ApiResponse<RepoSummary[]>> => {
    const cached = repoCache.get(projectId);
    if (cached) return { data: cached } as ApiResponse<RepoSummary[]>;
    const res = await api.get<ApiResponse<RepoSummary[]>>(`/projects/${projectId}/github/repos`);
    repoCache.set(projectId, res.data);
    return res;
  },

  listWorkflows: async (projectId: number, repoName: string): Promise<ApiResponse<WorkflowSummary[]>> => {
    const key = `${projectId}:${repoName}`;
    const cached = workflowCache.get(key);
    if (cached) return { data: cached } as ApiResponse<WorkflowSummary[]>;
    const qs = buildQueryString({ repoName });
    const res = await api.get<ApiResponse<WorkflowSummary[]>>(`/projects/${projectId}/github/workflows${qs}`);
    workflowCache.set(key, res.data);
    return res;
  },

  listBranches: async (projectId: number, repoName: string): Promise<ApiResponse<BranchSummary[]>> => {
    const qs = buildQueryString({ repoName });
    return api.get<ApiResponse<BranchSummary[]>>(`/projects/${projectId}/github/branches${qs}`);
  },

  refresh: () => {
    repoCache.clear();
    workflowCache.clear();
  },
};
