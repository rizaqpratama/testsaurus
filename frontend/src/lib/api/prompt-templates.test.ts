import { describe, it, expect, vi, beforeEach } from 'vitest';
import { promptTemplatesApi } from './prompt-templates';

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

describe('promptTemplatesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('listVersions calls GET /admin/prompts/versions', () => {
    promptTemplatesApi.listVersions();
    expect(mockApi.get).toHaveBeenCalledWith('/admin/prompts/versions');
  });

  it('getVersion calls GET /admin/prompts/versions/:id', () => {
    promptTemplatesApi.getVersion(5);
    expect(mockApi.get).toHaveBeenCalledWith('/admin/prompts/versions/5');
  });

  it('cloneVersion calls POST /admin/prompts/versions/:id/clone', () => {
    promptTemplatesApi.cloneVersion(3, 'Cloned Version');
    expect(mockApi.post).toHaveBeenCalledWith('/admin/prompts/versions/3/clone', { label: 'Cloned Version' });
  });

  it('activateVersion calls POST /admin/prompts/versions/:id/activate', () => {
    promptTemplatesApi.activateVersion(7);
    expect(mockApi.post).toHaveBeenCalledWith('/admin/prompts/versions/7/activate', {});
  });

  it('updateBlock calls PATCH /admin/prompts/versions/:versionId/blocks/:blockId', () => {
    promptTemplatesApi.updateBlock(2, 5, 'New block content');
    expect(mockApi.patch).toHaveBeenCalledWith('/admin/prompts/versions/2/blocks/5', { content: 'New block content' });
  });

  it('deleteVersion calls DELETE /admin/prompts/versions/:id', () => {
    promptTemplatesApi.deleteVersion(9);
    expect(mockApi.delete).toHaveBeenCalledWith('/admin/prompts/versions/9');
  });
});