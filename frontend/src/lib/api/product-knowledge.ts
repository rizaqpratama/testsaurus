import { api, getAuthHeaders } from './client';
import type { ApiResponse } from '@/types';

export interface KnowledgeDocument {
  id: number;
  projectId: number;
  name: string;
  description: string | null;
  sourceType: 'manual' | 'file' | 'confluence';
  sourceUrl: string | null;
  contentLength: number;
  chunkCount: number;
  indexedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReindexResult {
  documentId: number;
  chunksCreated: number;
  contentLength: number;
  indexedAt: string;
}

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export const productKnowledgeApi = {
  list: (projectId: number) =>
    api.get<ApiResponse<KnowledgeDocument[]>>(`/projects/${projectId}/knowledge`),

  get: (id: number) =>
    api.get<ApiResponse<KnowledgeDocument>>(`/knowledge/${id}`),

  createText: (projectId: number, data: { name: string; description?: string; content: string }) =>
    api.post<ApiResponse<KnowledgeDocument>>(`/projects/${projectId}/knowledge`, data),

  createConfluence: (projectId: number, data: { name: string; description?: string; url: string }) =>
    api.post<ApiResponse<KnowledgeDocument>>(`/projects/${projectId}/knowledge/confluence`, data),

  uploadFile: async (
    projectId: number,
    name: string,
    description: string,
    file: File,
  ): Promise<ApiResponse<KnowledgeDocument>> => {
    const formData = new FormData();
    formData.append('name', name);
    if (description) formData.append('description', description);
    formData.append('file', file);
    const res = await fetch(`${BASE_URL}/projects/${projectId}/knowledge/upload`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error((json as any)?.error?.message || `Upload failed with status ${res.status}`);
    }
    return res.json();
  },

  update: (id: number, data: Partial<{ name: string; description: string; content: string }>) =>
    api.patch<ApiResponse<KnowledgeDocument>>(`/knowledge/${id}`, data),

  delete: (id: number) =>
    api.delete<void>(`/knowledge/${id}`),

  getContent: (id: number) =>
    api.get<ApiResponse<{ content: string }>>(`/knowledge/${id}/content`),

  reindex: (id: number) =>
    api.post<ApiResponse<ReindexResult>>(`/knowledge/${id}/reindex`, {}),
};
