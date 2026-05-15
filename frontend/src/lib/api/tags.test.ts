import { describe, it, expect, vi, beforeEach } from 'vitest';
import { tagsApi } from './tags';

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

describe('tagsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listByProject calls GET /projects/:id/tags', () => {
    tagsApi.listByProject(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/tags');
  });

  it('create calls POST /projects/:id/tags', () => {
    tagsApi.create(1, { name: 'e2e', color: 'red' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/tags', { name: 'e2e', color: 'red' });
  });

  it('update calls PATCH /tags/:id', () => {
    tagsApi.update(5, { name: 'updated', color: 'blue' });
    expect(mockApi.patch).toHaveBeenCalledWith('/tags/5', { name: 'updated', color: 'blue' });
  });

  it('delete calls DELETE /tags/:id', () => {
    tagsApi.delete(3);
    expect(mockApi.delete).toHaveBeenCalledWith('/tags/3');
  });
});