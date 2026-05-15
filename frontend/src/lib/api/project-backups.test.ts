import { describe, it, expect, vi, beforeEach } from 'vitest';
import { projectBackupsApi } from './project-backups';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    upload: vi.fn(),
    download: vi.fn(),
    postForm: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('projectBackupsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects/:id/backups', () => {
    projectBackupsApi.list(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/backups');
  });

  it('create calls POST /projects/:id/backups', () => {
    projectBackupsApi.create(1);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/backups', {});
  });

  it('remove calls DELETE /projects/:id/backups/:backupId', () => {
    projectBackupsApi.remove(1, 5);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/backups/5');
  });

  it('download calls api.download with correct path', () => {
    projectBackupsApi.download(1, 5);
    expect(mockApi.download).toHaveBeenCalledWith('/projects/1/backups/5/download');
  });

  it('validateRestore calls api.postForm with FormData', async () => {
    const mockFile = new File(['data'], 'backup.zip');
    mockApi.postForm.mockResolvedValueOnce({ data: {} });
    await projectBackupsApi.validateRestore(1, mockFile);
    expect(mockApi.postForm).toHaveBeenCalledWith(
      '/projects/1/restore/validate',
      expect.any(FormData),
    );
    const formData = mockApi.postForm.mock.calls[0][1] as FormData;
    expect(formData.get('file')).toBe(mockFile);
  });

  it('restore calls api.postForm with FormData', async () => {
    const mockFile = new File(['data'], 'backup.zip');
    mockApi.postForm.mockResolvedValueOnce({ data: {} });
    await projectBackupsApi.restore(1, mockFile);
    expect(mockApi.postForm).toHaveBeenCalledWith(
      '/projects/1/restore',
      expect.any(FormData),
    );
  });
});