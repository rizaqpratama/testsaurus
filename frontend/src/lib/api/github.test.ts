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

  it('listWorkflows calls GET /projects/:id/github/workflows with repoName and ref', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listWorkflows(5, 'repo-a', 'develop');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/workflows?repoName=repo-a&ref=develop');
  });

  it('omits ref for workflows when branch is not set', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listWorkflows(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/workflows?repoName=repo-a');
  });

  it('listBranches calls GET /projects/:id/github/branches with repoName query param', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listBranches(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/branches?repoName=repo-a');
  });

  it('listTestDataProfiles calls GET /projects/:id/github/test-data-profiles with repo and ref', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'demo', path: 'tests/data/demo.yml' }] });
    await githubApi.listTestDataProfiles(5, 'repo-a', 'feat/login');
    expect(mockApi.get).toHaveBeenCalledWith(
      '/projects/5/github/test-data-profiles?repoName=repo-a&ref=feat%2Flogin',
    );
  });

  it('defaults ref to master for test data profiles when omitted', async () => {
    mockApi.get.mockResolvedValue({ data: [] });
    await githubApi.listTestDataProfiles(5, 'repo-a');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/5/github/test-data-profiles?repoName=repo-a&ref=master');
  });

  it('caches non-empty test data profiles per projectId+repoName+ref', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'demo', path: 'tests/data/demo.yml' }] });

    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');
    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');
    await githubApi.listTestDataProfiles(5, 'repo-a', 'develop');

    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('does not cache empty test data profile lists', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');
    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');

    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('caches repos on second call without re-fetching', async () => {
    mockApi.get.mockResolvedValue({ data: [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: false }] });

    await githubApi.listRepos(5);
    await githubApi.listRepos(5);

    expect(mockApi.get).toHaveBeenCalledTimes(1);
  });

  it('caches non-empty workflows per projectId+repoName+ref', async () => {
    mockApi.get.mockResolvedValue({
      data: [{ id: 1, name: 'ci', path: '.github/workflows/ci.yml', state: 'active' }],
    });

    await githubApi.listWorkflows(5, 'repo-a', 'main');
    await githubApi.listWorkflows(5, 'repo-a', 'main');
    await githubApi.listWorkflows(5, 'repo-a', 'develop');
    await githubApi.listWorkflows(5, 'repo-b', 'main');

    expect(mockApi.get).toHaveBeenCalledTimes(3);
  });

  it('does not cache empty workflow lists', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listWorkflows(5, 'repo-a', 'main');
    await githubApi.listWorkflows(5, 'repo-a', 'main');

    expect(mockApi.get).toHaveBeenCalledTimes(2);
  });

  it('refresh() clears both caches', async () => {
    mockApi.get.mockResolvedValue({ data: [] });

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');

    githubApi.refresh();

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');

    githubApi.refresh();

    await githubApi.listRepos(5);
    await githubApi.listWorkflows(5, 'repo-a');
    await githubApi.listTestDataProfiles(5, 'repo-a', 'main');

    expect(mockApi.get).toHaveBeenCalledTimes(8);
  });
});
