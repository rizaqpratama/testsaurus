import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listAllByProject, PROJECT_TEST_CASE_PAGE_SIZE, testCasesApi } from './test-cases';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>();
  return {
    ...actual,
    api: mockApi,
    getAuthHeaders: vi.fn(),
    streamSSE: vi.fn(),
    setAccessToken: vi.fn(),
  };
});

describe('testCasesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('search calls GET /test-cases with query string', () => {
    testCasesApi.search({ q: 'login', status: ['active'] });
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases?q=login&status=active');
  });

  it('search repeats the key for each value of a multi-valued filter', () => {
    testCasesApi.search({ q: 'login', status: ['active', 'draft'] });
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases?q=login&status=active&status=draft');
  });

  it('search sends automationTestCoverage', () => {
    testCasesApi.search({ q: 'login', automationTestCoverage: ['auto', 'manual'] });
    const called = mockApi.get.mock.calls[0][0];
    expect(called).toContain('automationTestCoverage=auto');
    expect(called).toContain('automationTestCoverage=manual');
  });

  it('listByFolder passes scalar sort params through the array filter', () => {
    testCasesApi.listByFolder(5, { limit: 1000, sortBy: 'sequence', sortDir: 'asc' });
    const called = mockApi.get.mock.calls[0][0];
    expect(called).toContain('sortBy=sequence');
    expect(called).toContain('sortDir=asc');
  });

  it('reorderFolder PUTs the complete ordered id list', () => {
    testCasesApi.reorderFolder(5, [3, 1, 2]);
    expect(mockApi.put).toHaveBeenCalledWith('/folders/5/test-cases/order', { orderedIds: [3, 1, 2] });
  });

  it('listByProject calls GET /projects/:id/test-cases', () => {
    testCasesApi.listByProject(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-cases');
  });

  it('listByProject passes query string when provided', () => {
    testCasesApi.listByProject(1, { q: 'test', status: ['draft'] });
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-cases?q=test&status=draft');
  });

  // The folder route drops every array-valued param. No caller passes one today,
  // but it means the multi-valued filters do not reach this endpoint.
  it('listByFolder filters out array fields from query', () => {
    testCasesApi.listByFolder(5, { q: 'test', tags: ['tag1', 'tag2'], status: ['active'] });
    const called = mockApi.get.mock.calls[0][0];
    expect(called).toContain('q=test');
    expect(called).not.toContain('tags');
    expect(called).not.toContain('status');
  });

  it('get calls GET /test-cases/:id', () => {
    testCasesApi.get(42);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/42');
  });

  it('create calls POST /folders/:id/test-cases', () => {
    testCasesApi.create(5, { title: 'New test' });
    expect(mockApi.post).toHaveBeenCalledWith('/folders/5/test-cases', { title: 'New test' });
  });

  it('update calls PATCH /test-cases/:id', () => {
    testCasesApi.update(7, { title: 'Updated', priority: 'high' });
    expect(mockApi.patch).toHaveBeenCalledWith('/test-cases/7', { title: 'Updated', priority: 'high' });
  });

  it('createEmbedded calls POST /projects/:id/embedded-scenarios', () => {
    testCasesApi.createEmbedded(1, { title: 'Embedded', content: 'Given...' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/embedded-scenarios', { title: 'Embedded', content: 'Given...' });
  });

  it('listEmbedded calls GET /projects/:id/embedded-scenarios', () => {
    testCasesApi.listEmbedded(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/embedded-scenarios');
  });

  it('getSteps calls GET /projects/:id/steps', () => {
    testCasesApi.getSteps(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/steps');
  });

  it('delete calls DELETE /test-cases/:id', () => {
    testCasesApi.delete(9);
    expect(mockApi.delete).toHaveBeenCalledWith('/test-cases/9');
  });

  it('getMetadata calls GET /test-cases/:id/metadata', () => {
    testCasesApi.getMetadata(3);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/3/metadata');
  });

  it('upsertMetadata calls PUT /test-cases/:id/metadata', () => {
    testCasesApi.upsertMetadata(3, [{ key: 'env', value: 'staging' }]);
    expect(mockApi.put).toHaveBeenCalledWith('/test-cases/3/metadata', { items: [{ key: 'env', value: 'staging' }] });
  });

  it('getSimilar calls GET /test-cases/:id/similar with limit', () => {
    testCasesApi.getSimilar(5, 20);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/5/similar?limit=20');
  });

  it('getSimilar defaults limit to 10', () => {
    testCasesApi.getSimilar(5);
    expect(mockApi.get).toHaveBeenCalledWith('/test-cases/5/similar?limit=10');
  });

  it('searchSemantic calls POST /projects/:id/test-cases/search-semantic', () => {
    testCasesApi.searchSemantic(1, 'login flow', 15, { tags: ['e2e'], status: ['active'] });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-cases/search-semantic', {
      q: 'login flow',
      limit: 15,
      tags: ['e2e'],
      status: ['active'],
    });
  });
});

describe('listAllByProject', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches every page until the reported total is loaded', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: [{ id: 1 }],
        meta: { page: 1, limit: PROJECT_TEST_CASE_PAGE_SIZE, total: 2, pages: 2, timestamp: '' },
      })
      .mockResolvedValueOnce({
        data: [{ id: 2 }],
        meta: { page: 2, limit: PROJECT_TEST_CASE_PAGE_SIZE, total: 2, pages: 2, timestamp: '' },
      });

    const result = await listAllByProject(9, { isEmbedded: false });

    expect(mockApi.get).toHaveBeenCalledTimes(2);
    expect(mockApi.get.mock.calls[0][0]).toContain(`limit=${PROJECT_TEST_CASE_PAGE_SIZE}`);
    expect(mockApi.get.mock.calls[0][0]).toContain('page=1');
    expect(mockApi.get.mock.calls[1][0]).toContain('page=2');
    expect(result.data.map((tc) => tc.id)).toEqual([1, 2]);
    expect(result.total).toBe(2);
    expect(result.complete).toBe(true);
  });

  it('marks the result incomplete when fewer rows arrive than the total', async () => {
    mockApi.get
      .mockResolvedValueOnce({
        data: [{ id: 1 }],
        meta: { page: 1, limit: PROJECT_TEST_CASE_PAGE_SIZE, total: 5, pages: 5, timestamp: '' },
      })
      .mockResolvedValueOnce({
        data: [],
        meta: { page: 2, limit: PROJECT_TEST_CASE_PAGE_SIZE, total: 5, pages: 5, timestamp: '' },
      });

    const result = await listAllByProject(9);

    expect(result.data).toHaveLength(1);
    expect(result.total).toBe(5);
    expect(result.complete).toBe(false);
  });
});
