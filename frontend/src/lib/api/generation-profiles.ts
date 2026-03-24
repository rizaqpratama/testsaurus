import { api } from './client';
import type { ApiResponse } from '@/types';

export interface GenerationProfile {
  id: number;
  projectId: number;
  name: string;
  description: string | null;
  content?: string;   // only present on GET /generation-profiles/:id
  createdAt: string;
  updatedAt: string;
}

export const generationProfilesApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<GenerationProfile[]>>(`/projects/${projectId}/generation-profiles`),

  get: (id: number) =>
    api.get<ApiResponse<GenerationProfile>>(`/generation-profiles/${id}`),

  create: (projectId: number, data: { name: string; description?: string; content: string }) =>
    api.post<ApiResponse<GenerationProfile>>(`/projects/${projectId}/generation-profiles`, data),

  update: (id: number, data: Partial<{ name: string; description: string; content: string }>) =>
    api.patch<ApiResponse<GenerationProfile>>(`/generation-profiles/${id}`, data),

  delete: (id: number) =>
    api.delete<void>(`/generation-profiles/${id}`),
};
