import { api } from './client';
import type {
  ApiResponse,
  ImportJobPlanPayload,
  JobPlanDocument,
  ProjectJobPlan,
} from '@/types';

export const projectJobPlansApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<ProjectJobPlan[]>>(`/projects/${projectId}/job-plans`),

  get: (projectId: number, id: number) =>
    api.get<ApiResponse<ProjectJobPlan>>(`/projects/${projectId}/job-plans/${id}`),

  create: (projectId: number, data: { key: string; document: JobPlanDocument }) =>
    api.post<ApiResponse<ProjectJobPlan>>(`/projects/${projectId}/job-plans`, data),

  update: (projectId: number, id: number, data: { key?: string; document?: JobPlanDocument }) =>
    api.patch<ApiResponse<ProjectJobPlan>>(`/projects/${projectId}/job-plans/${id}`, data),

  remove: (projectId: number, id: number) =>
    api.delete<void>(`/projects/${projectId}/job-plans/${id}`),

  import: (projectId: number, data: ImportJobPlanPayload) =>
    api.post<ApiResponse<ProjectJobPlan>>(`/projects/${projectId}/job-plans/import`, data),

  exportYaml: async (projectId: number, id: number): Promise<string> => {
    const response = await api.get<ApiResponse<string>>(`/projects/${projectId}/job-plans/${id}/export`);
    return response.data;
  },
};
