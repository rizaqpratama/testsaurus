import { describe, it, expect, vi, beforeEach } from 'vitest';
import { productKnowledgeApi } from './product-knowledge';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('productKnowledgeApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects/:id/knowledge', () => {
    productKnowledgeApi.list(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/knowledge');
  });

  it('get calls GET /knowledge/:id', () => {
    productKnowledgeApi.get(5);
    expect(mockApi.get).toHaveBeenCalledWith('/knowledge/5');
  });

  it('createText calls POST /projects/:id/knowledge', () => {
    productKnowledgeApi.createText(1, { name: 'Doc', content: 'Some content' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/knowledge', { name: 'Doc', content: 'Some content' });
  });

  it('createConfluence calls POST /projects/:id/knowledge/confluence', () => {
    productKnowledgeApi.createConfluence(1, { name: 'Conf Doc', url: 'https://conf.example.com' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/knowledge/confluence', { name: 'Conf Doc', url: 'https://conf.example.com' });
  });

  it('uploadFile calls api.upload with FormData', async () => {
    const mockFile = new File(['hello'], 'readme.txt');
    mockApi.upload.mockResolvedValueOnce({ data: { id: 1 } });
    await productKnowledgeApi.uploadFile(1, 'Readme', 'A readme file', mockFile);
    expect(mockApi.upload).toHaveBeenCalledWith(
      '/projects/1/knowledge/upload',
      expect.any(FormData),
    );
    const formData = mockApi.upload.mock.calls[0][1] as FormData;
    expect(formData.get('name')).toBe('Readme');
    expect(formData.get('description')).toBe('A readme file');
    expect(formData.get('file')).toBe(mockFile);
  });

  it('uploadFile omits description when empty', async () => {
    const mockFile = new File(['hello'], 'readme.txt');
    mockApi.upload.mockResolvedValueOnce({ data: { id: 1 } });
    await productKnowledgeApi.uploadFile(1, 'Readme', '', mockFile);
    const formData = mockApi.upload.mock.calls[0][1] as FormData;
    expect(formData.get('description')).toBeNull();
  });

  it('update calls PATCH /knowledge/:id', () => {
    productKnowledgeApi.update(3, { name: 'Updated doc' });
    expect(mockApi.patch).toHaveBeenCalledWith('/knowledge/3', { name: 'Updated doc' });
  });

  it('delete calls DELETE /knowledge/:id', () => {
    productKnowledgeApi.delete(7);
    expect(mockApi.delete).toHaveBeenCalledWith('/knowledge/7');
  });

  it('getContent calls GET /knowledge/:id/content', () => {
    productKnowledgeApi.getContent(4);
    expect(mockApi.get).toHaveBeenCalledWith('/knowledge/4/content');
  });

  it('reindex calls POST /knowledge/:id/reindex', () => {
    productKnowledgeApi.reindex(2);
    expect(mockApi.post).toHaveBeenCalledWith('/knowledge/2/reindex', {});
  });
});