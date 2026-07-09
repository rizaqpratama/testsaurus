import { describe, it, expect, vi, beforeEach } from 'vitest';
import { foldersApi } from './folders';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('foldersApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getTree calls GET /projects/:id/folders', () => {
    foldersApi.getTree(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders');
  });

  it('getTree includes testSuiteId query param when provided', () => {
    foldersApi.getTree(1, 5);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders?testSuiteId=5');
  });

  it('get calls GET /projects/:id/folders/:id', () => {
    foldersApi.get(1, 3);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders/3');
  });

  it('getTestCaseCounts calls GET /projects/:id/folders/test-case-counts', () => {
    foldersApi.getTestCaseCounts(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders/test-case-counts');
  });

  it('create calls POST /projects/:id/folders', () => {
    foldersApi.create(1, { name: 'New Folder', parentId: 2 });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/folders', { name: 'New Folder', parentId: 2 });
  });

  it('update calls PATCH /projects/:id/folders/:id', () => {
    foldersApi.update(1, 3, { name: 'Updated', description: 'desc' });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/folders/3', { name: 'Updated', description: 'desc' });
  });

  it('delete calls DELETE /projects/:id/folders/:id', () => {
    foldersApi.delete(1, 5);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/folders/5');
  });
});