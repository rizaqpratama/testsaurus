import { describe, it, expect, vi, beforeEach } from 'vitest';
import { rolesApi } from './roles';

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

describe('rolesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /roles', () => {
    rolesApi.list();
    expect(mockApi.get).toHaveBeenCalledWith('/roles');
  });

  it('create calls POST /roles', () => {
    rolesApi.create({ name: 'Admin', scopes: ['read', 'write'] });
    expect(mockApi.post).toHaveBeenCalledWith('/roles', { name: 'Admin', scopes: ['read', 'write'] });
  });

  it('update calls PATCH /roles/:id', () => {
    rolesApi.update(3, { name: 'Updated Role', scopes: ['read'] });
    expect(mockApi.patch).toHaveBeenCalledWith('/roles/3', { name: 'Updated Role', scopes: ['read'] });
  });

  it('remove calls DELETE /roles/:id', () => {
    rolesApi.remove(5);
    expect(mockApi.delete).toHaveBeenCalledWith('/roles/5');
  });
});