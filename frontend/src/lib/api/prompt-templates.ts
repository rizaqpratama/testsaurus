import { api } from './client';

export interface PromptBlockSummary {
  id: number;
  key: string;
  content: string;
  position: number;
}

export interface PromptVersionSummary {
  id: number;
  label: string;
  isActive: boolean;
  blockCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromptVersionDetail {
  id: number;
  label: string;
  isActive: boolean;
  blocks: PromptBlockSummary[];
  createdAt: string;
  updatedAt: string;
}

export const promptTemplatesApi = {
  listVersions: () => api.get<{ data: PromptVersionSummary[] }>('/admin/prompts/versions'),
  getVersion: (id: number) => api.get<{ data: PromptVersionDetail }>(`/admin/prompts/versions/${id}`),
  cloneVersion: (id: number, label: string) =>
    api.post<{ data: PromptVersionDetail }>(`/admin/prompts/versions/${id}/clone`, { label }),
  activateVersion: (id: number) =>
    api.post<{ data: PromptVersionDetail }>(`/admin/prompts/versions/${id}/activate`, {}),
  updateBlock: (versionId: number, blockId: number, content: string) =>
    api.patch<{ data: PromptBlockSummary }>(`/admin/prompts/versions/${versionId}/blocks/${blockId}`, { content }),
  deleteVersion: (id: number) => api.delete<void>(`/admin/prompts/versions/${id}`),
};
