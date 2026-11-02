import { api, buildQueryString } from './client';
import type { TestCase, ApiResponse, PaginatedResponse, MetadataItem, TestCaseTitleConflict } from '@/types';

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

export interface RefIdSyncResult {
  projectId: number;
  refIdPrefix: string;
  total: number;
  updated: number;
  alreadySynced: number;
  conflicts: { id: number; refId: string | null; target: string; reason: string }[];
}

export interface MetadataKeySuggestion {
  key: string;
  values: string[];
}

export interface TestCaseGherkinIssue {
  testCaseId: number;
  refId: string | null;
  title: string;
  reason: string;
}

export interface TestCaseQuery {
  q?: string;
  projectId?: number;
  folderId?: number;
  /** Multi-valued: matches any of these. Empty or absent means no filter. */
  status?: string[];
  priority?: string[];
  automationTestCoverage?: string[];
  tags?: string[];
  metadata?: { key: string; value: string }[];
  isEmbedded?: boolean;
  /**
   * Backend-side ordering. `sequence` is the drag-and-drop manual order.
   * Absent, the server default applies (relevance with `q`, recency without).
   */
  sortBy?: 'sequence' | 'title' | 'status' | 'priority' | 'coverage';
  sortDir?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface TestCaseSort {
  sortBy: NonNullable<TestCaseQuery['sortBy']>;
  sortDir: NonNullable<TestCaseQuery['sortDir']>;
}

export const PROJECT_TEST_CASE_PAGE_SIZE = 1000;

export interface ListAllByProjectResult {
  data: TestCase[];
  total: number;
  complete: boolean;
}

/** Walks paginated project test-case results until every row is loaded. */
export async function listAllByProject(
  projectId: number,
  query?: Omit<TestCaseQuery, 'page' | 'limit'>,
): Promise<ListAllByProjectResult> {
  const all: TestCase[] = [];
  let page = 1;
  let total = 0;

  while (true) {
    const response = await testCasesApi.listByProject(projectId, {
      ...query,
      page,
      limit: PROJECT_TEST_CASE_PAGE_SIZE,
    });
    total = response.meta.total;
    all.push(...response.data);

    if (response.data.length === 0 || all.length >= total) break;
    page += 1;
  }

  return { data: all, total, complete: all.length >= total };
}

export const testCasesApi = {
  syncRefIds: (projectId: number) =>
    api.post<ApiResponse<RefIdSyncResult>>(`/projects/${projectId}/test-cases/sync-ref-ids`, {}),
  search: (query: TestCaseQuery) =>
    api.get<PaginatedResponse<TestCase>>(`/test-cases${buildQueryString(query as Record<string, unknown>)}`),

  listByProject: (projectId: number, query?: TestCaseQuery) =>
    api.get<PaginatedResponse<TestCase>>(
      `/projects/${projectId}/test-cases${query ? buildQueryString(query as Record<string, unknown>) : ''}`,
    ),

  listGherkinIssues: (
    projectId: number,
    query?: TestCaseQuery & { page?: number; limit?: number; testCaseId?: number },
    signal?: AbortSignal,
  ) =>
    api.get<PaginatedResponse<TestCaseGherkinIssue>>(
      `/projects/${projectId}/test-cases/gherkin-issues${query ? buildQueryString(query as Record<string, unknown>) : ''}`,
      { signal },
    ),

  listByFolder: (folderId: number, query?: TestCaseQuery) => {
    const filtered = query
      ? Object.fromEntries(Object.entries(query).filter(([, v]) => !Array.isArray(v)))
      : {};
    return api.get<PaginatedResponse<TestCase>>(
      `/folders/${folderId}/test-cases${buildQueryString(filtered)}`,
    );
  },

  get: (id: number) => api.get<ApiResponse<TestCase>>(`/test-cases/${id}`),

  /**
   * Existing test cases in the project already using this exact title (case and
   * surrounding whitespace ignored). Drives the soft duplicate-name warning.
   */
  findTitleConflicts: (projectId: number, title: string, excludeId?: number) =>
    api.get<ApiResponse<TestCaseTitleConflict[]>>(
      `/projects/${projectId}/test-cases/title-conflicts${buildQueryString({ title, excludeId })}`,
    ),

  create: (
    folderId: number,
    data: {
      title: string;
      content?: string;
      description?: string;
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
    description: string;
    status: string;
    priority: string;
    automationTestCoverage: string;
    isEmbedded: boolean;
    folderId: number;
    metadata: { key: string; value: string }[];
    tagIds: number[];
  }>) => api.patch<ApiResponse<TestCase>>(`/test-cases/${id}`, data),

  /**
   * Copies a test case under a new title, into `folderId` when given and into
   * its own folder otherwise. The target folder must be in the same project.
   */
  duplicate: (id: number, data: { title: string; folderId?: number }) =>
    api.post<ApiResponse<TestCase>>(`/test-cases/${id}/duplicate`, data),

  /**
   * Rewrites a folder's manual order. `orderedIds` must be the folder's
   * complete membership — the server rejects partial lists.
   */
  reorderFolder: (folderId: number, orderedIds: number[]) =>
    api.put<ApiResponse<{ reordered: number }>>(`/folders/${folderId}/test-cases/order`, { orderedIds }),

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

  /** Metadata keys used in the project, each with the values recorded for it. */
  getMetadataKeys: (projectId: number) =>
    api.get<ApiResponse<MetadataKeySuggestion[]>>(
      `/projects/${projectId}/test-cases/metadata-keys`,
    ),

  /**
   * Applies one tag operation to every id. The server does it in one
   * transaction: a failure leaves every selected case unchanged.
   */
  applyBulkTags: (
    projectId: number,
    data: { testCaseIds: number[]; mode: 'replace' | 'append' | 'remove'; tagIds: number[] },
  ) => api.post<ApiResponse<{ updated: number }>>(`/projects/${projectId}/test-cases/tags`, data),

  delete: (id: number) => api.delete<void>(`/test-cases/${id}`),

  getMetadata: (id: number) =>
    api.get<ApiResponse<MetadataItem[]>>(`/test-cases/${id}/metadata`),
  upsertMetadata: (id: number, items: { key: string; value: string }[]) =>
    api.put<ApiResponse<MetadataItem[]>>(`/test-cases/${id}/metadata`, { items }),

  getSimilar: (id: number, limit = 10) =>
    api.get<ApiResponse<SimilarTestCase[]>>(`/test-cases/${id}/similar?limit=${limit}`),

  searchSemantic: (projectId: number, q: string, limit = 20, filters?: { tags?: string[]; status?: string[]; priority?: string[]; automationTestCoverage?: string[]; folderId?: number; metadata?: { key: string; value: string }[] }) =>
    api.post<ApiResponse<SimilarTestCase[]>>(
      `/projects/${projectId}/test-cases/search-semantic`,
      { q, limit, ...filters },
    ),
};
