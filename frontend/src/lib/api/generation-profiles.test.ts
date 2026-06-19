import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generationProfilesApi } from './generation-profiles';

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

describe('generationProfilesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects/:id/generation-profiles', () => {
    generationProfilesApi.list(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/generation-profiles');
  });

  it('get calls GET /generation-profiles/:id', () => {
    generationProfilesApi.get(5);
    expect(mockApi.get).toHaveBeenCalledWith('/generation-profiles/5');
  });

  it('create calls POST /projects/:id/generation-profiles', () => {
    generationProfilesApi.create(1, { name: 'Profile 1', content: 'Given...' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/generation-profiles', { name: 'Profile 1', content: 'Given...' });
  });

  it('update calls PATCH /generation-profiles/:id', () => {
    generationProfilesApi.update(3, { name: 'Updated Profile' });
    expect(mockApi.patch).toHaveBeenCalledWith('/generation-profiles/3', { name: 'Updated Profile' });
  });

  it('delete calls DELETE /generation-profiles/:id', () => {
    generationProfilesApi.delete(7);
    expect(mockApi.delete).toHaveBeenCalledWith('/generation-profiles/7');
  });
});