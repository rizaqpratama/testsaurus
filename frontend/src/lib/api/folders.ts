import { api } from './client';
import type { Folder, ApiResponse } from '@/types';
import type { TestCaseDeleteImpact } from '@testsaurus/shared';

export const foldersApi = {
  getTree: (projectId: number, testSuiteId?: number) =>
    api.get<ApiResponse<Folder[]>>(`/projects/${projectId}/folders${testSuiteId ? `?testSuiteId=${testSuiteId}` : ''}`),
  get: (projectId: number, id: number) =>
    api.get<ApiResponse<Folder>>(`/projects/${projectId}/folders/${id}`),
  getTestCaseCounts: (projectId: number) =>
    api.get<ApiResponse<Record<number, number>>>(`/projects/${projectId}/folders/test-case-counts`),
  create: (projectId: number, data: { name: string; testSuiteId?: number; parentId?: number; position?: number }) =>
    api.post<ApiResponse<Folder>>(`/projects/${projectId}/folders`, data),
  update: (projectId: number, id: number, data: Partial<{ name: string; testSuiteId: number; parentId: number; position: number; description: string; background: string }>) =>
    api.patch<ApiResponse<Folder>>(`/projects/${projectId}/folders/${id}`, data),
  /** `confirm` is required when cases in the folder are used by test runs. */
  delete: (projectId: number, id: number, confirm?: string) =>
    api.delete<void>(`/projects/${projectId}/folders/${id}${confirm ? `?confirm=${encodeURIComponent(confirm)}` : ''}`),
  getDeleteImpact: (projectId: number, id: number) =>
    api.get<ApiResponse<TestCaseDeleteImpact>>(`/projects/${projectId}/folders/${id}/delete-impact`),
};
