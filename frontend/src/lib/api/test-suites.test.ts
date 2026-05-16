import { describe, it, expect, vi, beforeEach } from 'vitest';
import { testSuitesApi } from './test-suites';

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

describe('testSuitesApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /projects/:id/test-suites', () => {
    testSuitesApi.list(1);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-suites');
  });

  it('get calls GET /projects/:id/test-suites/:id', () => {
    testSuitesApi.get(1, 3);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/test-suites/3');
  });

  it('create calls POST /projects/:id/test-suites', () => {
    testSuitesApi.create(1, { name: 'Suite 1', githubRepoUrl: 'https://github.com/org/repo' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites', { name: 'Suite 1', githubRepoUrl: 'https://github.com/org/repo' });
  });

  it('update calls PATCH /projects/:id/test-suites/:id', () => {
    testSuitesApi.update(1, 3, { name: 'Updated Suite' });
    expect(mockApi.patch).toHaveBeenCalledWith('/projects/1/test-suites/3', { name: 'Updated Suite' });
  });

  it('delete calls DELETE /projects/:id/test-suites/:id', () => {
    testSuitesApi.delete(1, 5);
    expect(mockApi.delete).toHaveBeenCalledWith('/projects/1/test-suites/5');
  });

  it('startGithubConnect calls POST /projects/:id/test-suites/:id/github/connect/start', () => {
    testSuitesApi.startGithubConnect(1, 3);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/github/connect/start', {});
  });

  it('completeGithubConnect calls POST with state and installationId', () => {
    testSuitesApi.completeGithubConnect(1, 3, { state: 'abc123', installationId: 'inst-1' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/github/connect/complete', { state: 'abc123', installationId: 'inst-1' });
  });

  it('validateGithubConfig calls POST /projects/:id/test-suites/:id/github/validate', () => {
    testSuitesApi.validateGithubConfig(1, 3, { githubRepoOwner: 'org', githubRepoName: 'repo' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/github/validate', { githubRepoOwner: 'org', githubRepoName: 'repo' });
  });

  it('disconnectGithub calls POST /projects/:id/test-suites/:id/github/disconnect', () => {
    testSuitesApi.disconnectGithub(1, 3);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/test-suites/3/github/disconnect', {});
  });
});