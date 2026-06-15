import { api } from './client';
import type {
  ApiResponse,
  CreateTestRunArchivalPolicyPayload,
  TestRunArchivalExecution,
  TestRunArchivalPolicy,
  UpdateTestRunArchivalPolicyPayload,
} from '@/types';

export const testRunArchivalPoliciesApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<TestRunArchivalPolicy[]>>(`/projects/${projectId}/test-run-archival-policies`),
  create: (projectId: number, body: CreateTestRunArchivalPolicyPayload) =>
    api.post<ApiResponse<TestRunArchivalPolicy>>(`/projects/${projectId}/test-run-archival-policies`, body),
  update: (projectId: number, id: string, body: UpdateTestRunArchivalPolicyPayload) =>
    api.patch<ApiResponse<TestRunArchivalPolicy>>(`/projects/${projectId}/test-run-archival-policies/${id}`, body),
  remove: (projectId: number, id: string) =>
    api.delete<ApiResponse<{ deleted: true }>>(`/projects/${projectId}/test-run-archival-policies/${id}`),
  trigger: (projectId: number, id: string) =>
    api.post<ApiResponse<TestRunArchivalExecution>>(`/projects/${projectId}/test-run-archival-policies/${id}/trigger`, {}),
  executions: (projectId: number, id: string) =>
    api.get<ApiResponse<TestRunArchivalExecution[]>>(`/projects/${projectId}/test-run-archival-policies/${id}/executions`),
};
