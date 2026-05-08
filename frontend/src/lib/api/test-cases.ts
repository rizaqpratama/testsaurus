import { api } from './client';
import type { TestCase, ApiResponse, PaginatedResponse, MetadataItem, Tag } from '@/types';

export interface SimilarTestCase {
  id: number;
  refId: string;
  title: string;
  projectId: number;
  folderId: number | null;
  status: string;
  priority: string;
  similarity: number;
}

export interface TestCaseQuery {
  q?: string;
  projectId?: number;
  folderId?: number;
  status?: string;
  priority?: string;
  tags?: string[];
  metadata?: { key: string; value: string }[];
  isEmbedded?: boolean;
  page?: number;
  limit?: number;
}

export const testCasesApi = {
  search: (query: TestCaseQuery) => {
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        if (Array.isArray(v)) v.forEach((item) => params.append(k, item));
        else if (k === 'metadata' && typeof v === 'object') params.set(k, JSON.stringify(v));
        else params.set(k, String(v));
      }
    });
    return api.get<PaginatedResponse<TestCase>>(`/test-cases?${params}`);
  },

  listByProject: (projectId: number, query?: TestCaseQuery) => {
    const params = new URLSearchParams();
    if (query) {
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') {
          if (Array.isArray(v)) v.forEach((item) => params.append(k, item));
          else params.set(k, String(v));
        }
      });
    }
    return api.get<PaginatedResponse<TestCase>>(
      `/projects/${projectId}/test-cases?${params}`,
    );
  },

  listByFolder: (folderId: number, query?: TestCaseQuery) => {
    const params = new URLSearchParams();
    if (query) {
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      });
    }
    return api.get<PaginatedResponse<TestCase>>(
      `/folders/${folderId}/test-cases?${params}`,
    );
  },

  get: (id: number) => api.get<ApiResponse<TestCase>>(`/test-cases/${id}`),

  create: (
    folderId: number,
    data: {
      title: string;
      content?: string;
      status?: string;
      priority?: string;
      automationTestCoverage?: string;
      metadata?: { key: string; value: string }[];
      tagIds?: number[];
    },
  ) => api.post<ApiResponse<TestCase>>(`/folders/${folderId}/test-cases`, data),

  update: (id: number, data: Partial<{
    title: string;
    content: string;
    status: string;
    priority: string;
    automationTestCoverage: string;
    isEmbedded: boolean;
    folderId: number;
    metadata: { key: string; value: string }[];
    tagIds: number[];
  }>) => api.patch<ApiResponse<TestCase>>(`/test-cases/${id}`, data),

  createEmbedded: (
    projectId: number,
    data: {
      title: string;
      content?: string;
      status?: string;
      priority?: string;
      metadata?: { key: string; value: string }[];
      tagIds?: number[];
    },
  ) => api.post<ApiResponse<TestCase>>(`/projects/${projectId}/embedded-scenarios`, data),

  listEmbedded: (projectId: number) =>
    api.get<PaginatedResponse<TestCase>>(`/projects/${projectId}/embedded-scenarios`),

  getSteps: (projectId: number) =>
    api.get<ApiResponse<string[]>>(`/projects/${projectId}/steps`),

  delete: (id: number) => api.delete<void>(`/test-cases/${id}`),

  getMetadata: (id: number) =>
    api.get<ApiResponse<MetadataItem[]>>(`/test-cases/${id}/metadata`),
  upsertMetadata: (id: number, items: { key: string; value: string }[]) =>
    api.put<ApiResponse<MetadataItem[]>>(`/test-cases/${id}/metadata`, { items }),

  getSimilar: (id: number, limit = 10) =>
    api.get<ApiResponse<SimilarTestCase[]>>(`/test-cases/${id}/similar?limit=${limit}`),

  searchSemantic: (projectId: number, q: string, limit = 20, filters?: { tags?: string[]; status?: string; priority?: string; folderId?: number }) =>
    api.post<ApiResponse<SimilarTestCase[]>>(
      `/projects/${projectId}/test-cases/search-semantic`,
      { q, limit, ...filters },
    ),
};
