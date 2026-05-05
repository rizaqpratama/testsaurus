import { api } from './client';

export interface Schedule {
  id: string;
  name: string;
  jobType: string;
  payload: Record<string, unknown> | null;
  cronExpression: string;
  timezone: string;
  isEnabled: boolean;
  projectId: number | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  executionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleExecution {
  id: string;
  scheduleId: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: string;
  finishedAt: string | null;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSchedulePayload {
  name: string;
  jobType: string;
  payload?: Record<string, unknown>;
  cronExpression: string;
  timezone?: string;
  isEnabled?: boolean;
  projectId?: number;
}

export const schedulesApi = {
  // Global admin
  list: () => api.get<{ data: Schedule[] }>('/schedules'),
  create: (body: CreateSchedulePayload) => api.post<{ data: Schedule }>('/schedules', body),
  update: (id: string, body: Partial<CreateSchedulePayload>) =>
    api.patch<{ data: Schedule }>(`/schedules/${id}`, body),
  remove: (id: string) => api.delete<{ data: { deleted: true } }>(`/schedules/${id}`),
  trigger: (id: string) => api.post<{ data: ScheduleExecution }>(`/schedules/${id}/trigger`, {}),
  executions: (id: string) => api.get<{ data: ScheduleExecution[] }>(`/schedules/${id}/executions`),

  // Project-scoped
  listProject: (projectId: number) =>
    api.get<{ data: Schedule[] }>(`/projects/${projectId}/schedules`),
  createProject: (projectId: number, body: CreateSchedulePayload) =>
    api.post<{ data: Schedule }>(`/projects/${projectId}/schedules`, body),
  updateProject: (projectId: number, id: string, body: Partial<CreateSchedulePayload>) =>
    api.patch<{ data: Schedule }>(`/projects/${projectId}/schedules/${id}`, body),
  removeProject: (projectId: number, id: string) =>
    api.delete<{ data: { deleted: true } }>(`/projects/${projectId}/schedules/${id}`),
  triggerProject: (projectId: number, id: string) =>
    api.post<{ data: ScheduleExecution }>(`/projects/${projectId}/schedules/${id}/trigger`, {}),
  executionsProject: (projectId: number, id: string) =>
    api.get<{ data: ScheduleExecution[] }>(`/projects/${projectId}/schedules/${id}/executions`),
};
