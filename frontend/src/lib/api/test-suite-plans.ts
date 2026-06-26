import { api } from './client';
import type { ApiResponse, TestSuiteWorkflow, TestSuiteBambooPlan } from '@/types';

export const testSuitePlansApi = {
  listWorkflows: (projectId: number, suiteId: number) =>
    api.get<ApiResponse<TestSuiteWorkflow[]>>(`/projects/${projectId}/test-suites/${suiteId}/workflows`),

  createWorkflow: (
    projectId: number,
    suiteId: number,
    data: { name: string; workflowFile: string; githubRepoName?: string; defaultBranch?: string; isDefault?: boolean },
  ) => api.post<ApiResponse<TestSuiteWorkflow>>(`/projects/${projectId}/test-suites/${suiteId}/workflows`, data),

  updateWorkflow: (
    projectId: number,
    suiteId: number,
    workflowId: number,
    data: Partial<{ name: string; workflowFile: string; githubRepoName: string; defaultBranch: string; isDefault: boolean }>,
  ) => api.patch<ApiResponse<TestSuiteWorkflow>>(`/projects/${projectId}/test-suites/${suiteId}/workflows/${workflowId}`, data),

  deleteWorkflow: (projectId: number, suiteId: number, workflowId: number) =>
    api.delete<void>(`/projects/${projectId}/test-suites/${suiteId}/workflows/${workflowId}`),

  listBambooPlans: (projectId: number, suiteId: number) =>
    api.get<ApiResponse<TestSuiteBambooPlan[]>>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans`),

  createBambooPlan: (
    projectId: number,
    suiteId: number,
    data: { name: string; planKey: string; isDefault?: boolean },
  ) => api.post<ApiResponse<TestSuiteBambooPlan>>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans`, data),

  updateBambooPlan: (
    projectId: number,
    suiteId: number,
    planId: number,
    data: Partial<{ name: string; planKey: string; isDefault: boolean }>,
  ) => api.patch<ApiResponse<TestSuiteBambooPlan>>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans/${planId}`, data),

  deleteBambooPlan: (projectId: number, suiteId: number, planId: number) =>
    api.delete<void>(`/projects/${projectId}/test-suites/${suiteId}/bamboo-plans/${planId}`),
};
