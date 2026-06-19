import { describe, it, expect, vi, beforeEach } from 'vitest';
import { projectsApi } from './projects';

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

describe('projectsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects', () => {
    projectsApi.list();
    expect(mockApi.get).toHaveBeenCalledWith('/projects');
  });

  it('get calls GET /projects/:id', () => {
    projectsApi.get(5);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5');
  });

  it('create calls POST /projects', () => {
    projectsApi.create({ name: 'New Project' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects', { name: 'New Project' });
  });

  it('update calls PATCH /projects/:id', () => {
    projectsApi.update(3, { name: 'Updated' });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/3', { name: 'Updated' });
  });

  it('delete calls DELETE /projects/:id', () => {
    projectsApi.delete(7);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/7');
  });

  it('getFolders calls GET /projects/:id/folders', () => {
    projectsApi.getFolders(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/folders');
  });

  it('getStats calls GET /projects/:id/stats', () => {
    projectsApi.getStats(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/stats');
  });
});