import { describe, it, expect, vi, beforeEach } from 'vitest';
import { githubApi } from './github';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn((params: Record<string, unknown>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    }
    const str = qs.toString();
    return str ? `?${str}` : '';
  }),
}));

describe('githubApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    githubApi.refresh();
  });

  it('listRepos calls GET /projects/:id/github/repos', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true }] });
    await githubApi.listRepos(5);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/repos');
  });

  it('listWorkflows calls GET /projects/:id/github/workflows with repoName query param', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listWorkflows(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/workflows?repoName=repo-a');
  });

  it('listBranches calls GET /projects/:id/github/branches with repoName query param', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listBranches(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/branches?repoName=repo-a');
  });

  it('caches repos on second call without re-fetching', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: false }] });

    await githubApi.listRepos(5);
    await githubApi.listRepos(5);

    expect(mockApi.get).toHaveBeenCalledTimes(1);
  });

  it('caches workflows per projectId+repoName', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listWorkflows(5, 'repo-b');

    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('refresh() clears both caches', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');

    githubApi.refresh();

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');

    expect(mockApi.get).toHaveBeenCalledTimes(4);
  });
});
