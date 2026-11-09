import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { GithubService } from '../src/test-execution/adapters/github/github.service';
import { GithubCatalogClient } from '../src/test-management/adapters/github-catalog.client';
import { GithubDiscoveryAccessResolver } from '../src/test-management/domain/github-discovery-access';
import { ListGithubBranchesUseCase } from '../src/test-management/features/list-github-branches/list-github-branches.use-case';
import { ListGithubRepositoriesUseCase } from '../src/test-management/features/list-github-repositories/list-github-repositories.use-case';
import { ListGithubTestDataProfilesUseCase } from '../src/test-management/features/list-github-test-data-profiles/list-github-test-data-profiles.use-case';
import { ListGithubWorkflowsUseCase } from '../src/test-management/features/list-github-workflows/list-github-workflows.use-case';

describe('GithubService', () => {
  let service: {
    headers: GithubCatalogClient['headers']; getWorkflowRunAttempt: GithubService['getWorkflowRunAttempt'];
    listRepos(projectId: number, userId: number): ReturnType<ListGithubRepositoriesUseCase['execute']>;
    listWorkflows(projectId: number, repoName: string, userId: number, ref?: string): ReturnType<ListGithubWorkflowsUseCase['execute']>;
    listBranches(projectId: number, repoName: string, userId: number): ReturnType<ListGithubBranchesUseCase['execute']>;
    listTestDataProfiles(projectId: number, repoName: string, userId: number, ref?: string): ReturnType<ListGithubTestDataProfilesUseCase['execute']>;
  };
  let usersService: { resolveGithubToken: vi.Mock };
  let projectRepo: { findOne: vi.Mock };

  function mockFetchSequence(...responses: Array<Partial<Response> & { json?: () => Promise<unknown> }>) {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    responses.forEach((response) => {
      fetchMock.mockResolvedValueOnce(response as Response);
    });
    return fetchMock;
  }

  function mockOrgNotFoundThenUserRepos(repos: unknown[]) {
    return mockFetchSequence(
      { ok: false, status: 404, text: async () => 'Not Found' },
      { ok: true, json: async () => repos },
    );
  }

  beforeEach(async () => {
    usersService = { resolveGithubToken: vi.fn() };
    projectRepo = { findOne: vi.fn() };

    const access = new GithubDiscoveryAccessResolver(usersService as any, projectRepo as any);
    const client = new GithubCatalogClient();
    const runtime = new GithubService();
    service = {
      headers: client.headers.bind(client), getWorkflowRunAttempt: runtime.getWorkflowRunAttempt.bind(runtime),
      listRepos: (projectId, userId) => new ListGithubRepositoriesUseCase(access, client).execute({ projectId, userId }),
      listWorkflows: (projectId, repoName, userId, ref) => new ListGithubWorkflowsUseCase(access, client).execute({ projectId, repoName, userId, ref }),
      listBranches: (projectId, repoName, userId) => new ListGithubBranchesUseCase(access, client).execute({ projectId, repoName, userId }),
      listTestDataProfiles: (projectId, repoName, userId, ref) => new ListGithubTestDataProfilesUseCase(access, client).execute({ projectId, repoName, userId, ref }),
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('headers()', () => {
    it('returns GitHub API headers with bearer token', () => {
      const result = service.headers('ghp_test');
      expect(result.Authorization).toBe('Bearer ghp_test');
      expect(result.Accept).toBe('application/vnd.github+json');
      expect(result['X-GitHub-Api-Version']).toBe('2022-11-28');
    });
  });

  describe('listRepos()', () => {
    it('throws BadRequestException when PAT is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue(null);

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
      await expect(service.listRepos(1, 1)).rejects.toThrow('GitHub PAT not configured');
    });

    it('throws BadRequestException when owner is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: null });

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
      await expect(service.listRepos(1, 1)).rejects.toThrow('GitHub owner is not configured');
    });

    it('returns org repos from /orgs/{owner}/repos when owner is an organization', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });

      const fetchMock = mockFetchSequence({
        ok: true,
        json: async () => [
          { name: 'repo-a', full_name: 'my-org/repo-a', owner: { login: 'my-org' }, private: true },
          { name: 'repo-b', full_name: 'my-org/repo-b', owner: { login: 'my-org' }, private: false },
        ],
      });

      const result = await service.listRepos(1, 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true });
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/orgs/my-org/repos?per_page=100&type=all',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('filters user repos to the configured owner when /orgs/{owner}/repos returns 404', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });

      const fetchMock = mockOrgNotFoundThenUserRepos([
        { name: 'repo-a', full_name: 'my-org/repo-a', owner: { login: 'my-org' }, private: true },
        { name: 'repo-b', full_name: 'my-org/repo-b', owner: { login: 'my-org' }, private: false },
        { name: 'other', full_name: 'other-org/other', owner: { login: 'other-org' }, private: false },
      ]);

      const result = await service.listRepos(1, 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true });
      expect(result[1]).toEqual({ name: 'repo-b', fullName: 'my-org/repo-b', owner: 'my-org', private: false });
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator,organization_member',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });

    it('matches owner case-insensitively on the user repos fallback', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'My-Org' });

      mockOrgNotFoundThenUserRepos([
        { name: 'repo-a', full_name: 'my-org/repo-a', owner: { login: 'my-org' }, private: true },
      ]);

      const result = await service.listRepos(1, 1);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('repo-a');
    });

    it('returns empty array when GitHub returns no repos', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      mockOrgNotFoundThenUserRepos([]);

      const result = await service.listRepos(1, 1);
      expect(result).toEqual([]);
    });

    it('throws BadRequestException (not 401) on GitHub 401 so the frontend does not log the user out', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      mockFetchSequence(
        { ok: false, status: 404, text: async () => 'Not Found' },
        { ok: false, status: 401, text: async () => 'Bad credentials' },
      );

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
    });

    it('throws HttpException 429 on 403 with rate limit body', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      mockFetchSequence(
        { ok: false, status: 404, text: async () => 'Not Found' },
        { ok: false, status: 403, text: async () => 'API rate limit exceeded' },
      );

      await expect(service.listRepos(1, 1)).rejects.toMatchObject({
        status: 429,
      });
    });

    it('throws BadRequestException on 403 without rate limit', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      mockFetchSequence(
        { ok: false, status: 404, text: async () => 'Not Found' },
        { ok: false, status: 403, text: async () => 'Forbidden' },
      );

      await expect(service.listRepos(1, 1)).rejects.toThrow(BadRequestException);
    });
  });

  describe('listWorkflows()', () => {
    beforeEach(() => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
    });

    it('lists workflow yaml files from .github/workflows at ref', async () => {
      mockFetchSequence({
        ok: true,
        json: async () => ([
          { path: '.github/workflows/ci.yml', type: 'file' },
          { path: '.github/workflows/release.yaml', type: 'file' },
          { path: '.github/workflows/README.md', type: 'file' },
        ]),
      });

      const result = await service.listWorkflows(1, 'repo-a', 1, 'develop');

      expect(result).toEqual([
        expect.objectContaining({ name: 'ci', path: '.github/workflows/ci.yml', state: 'active' }),
        expect.objectContaining({ name: 'release', path: '.github/workflows/release.yaml', state: 'active' }),
      ]);
    });

    it('uses the repository default branch when ref is omitted', async () => {
      const fetchMock = mockFetchSequence(
        { ok: true, json: async () => ({ default_branch: 'main' }) },
        { ok: true, json: async () => [] },
      );

      await service.listWorkflows(1, 'repo-a', 1);

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        'https://api.github.com/repos/my-org/repo-a',
        expect.any(Object),
      );
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        'https://api.github.com/repos/my-org/repo-a/contents/.github/workflows?ref=main',
        expect.any(Object),
      );
    });

    it('returns empty array when the workflows directory is missing', async () => {
      mockFetchSequence({ ok: false, status: 404, text: async () => 'Not Found' });

      const result = await service.listWorkflows(1, 'repo-a', 1, 'missing-branch');
      expect(result).toEqual([]);
    });

    it('throws BadRequestException when PAT is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue(null);

      await expect(service.listWorkflows(1, 'repo-a', 1)).rejects.toThrow(BadRequestException);
      await expect(service.listWorkflows(1, 'repo-a', 1)).rejects.toThrow('GitHub PAT not configured');
    });

    it('encodes owner and repo name in the URL', async () => {
      const fetchMock = mockFetchSequence({
        ok: true,
        json: async () => ([{ path: '.github/workflows/ci.yml', type: 'file' }]),
      });

      await service.listWorkflows(1, 'repo with spaces', 1, 'main');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/my-org/repo%20with%20spaces/contents/.github/workflows?ref=main',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });
  });

  describe('listBranches()', () => {
    beforeEach(() => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
    });

    it('maps branch fields and encodes the repository name', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => [
          { name: 'main', commit: { sha: 'abc123' }, protected: true },
          { name: 'feature/login', commit: { sha: 'def456' }, protected: false },
        ],
      } as any);

      const result = await service.listBranches(1, 'repo with spaces', 1);

      expect(result).toEqual([
        { name: 'main', commitSha: 'abc123', protected: true },
        { name: 'feature/login', commitSha: 'def456', protected: false },
      ]);
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/my-org/repo%20with%20spaces/branches?per_page=100&page=1',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });

    it('loads every page of branches', async () => {
      const firstPage = Array.from({ length: 100 }, (_, index) => ({
        name: `branch-${index}`,
        commit: { sha: `sha-${index}` },
        protected: false,
      }));
      const fetchMock = mockFetchSequence(
        { ok: true, json: async () => firstPage },
        { ok: true, json: async () => [{ name: 'last', commit: { sha: 'last-sha' }, protected: true }] },
      );

      const result = await service.listBranches(1, 'repo-a', 1);

      expect(result).toHaveLength(101);
      expect(result[result.length - 1]).toEqual({ name: 'last', commitSha: 'last-sha', protected: true });
      expect(fetchMock).toHaveBeenNthCalledWith(
        2,
        'https://api.github.com/repos/my-org/repo-a/branches?per_page=100&page=2',
        expect.any(Object),
      );
    });

    it('maps GitHub repository errors consistently', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 404,
        text: async () => 'Not Found',
      } as any);

      await expect(service.listBranches(1, 'missing', 1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('listTestDataProfiles()', () => {
    beforeEach(() => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
    });

    it('maps flat and nested yml profiles and excludes config.yml', async () => {
      mockFetchSequence(
        { ok: true, json: async () => ({ sha: 'commit-sha' }) },
        {
          ok: true,
          json: async () => ({
            tree: [
              { path: 'tests/data/config.yml', type: 'blob' },
              { path: 'tests/data/default.yml', type: 'blob' },
              { path: 'tests/data/demo.yml', type: 'blob' },
              { path: 'tests/data/sg/foo.yml', type: 'blob' },
              { path: 'tests/data/images/ticket.png', type: 'blob' },
              { path: 'README.md', type: 'blob' },
              { path: 'tests/data/kml', type: 'tree' },
            ],
          }),
        },
      );

      const result = await service.listTestDataProfiles(1, 'repo-a', 1, 'master');

      expect(result).toEqual([
        { name: 'default', path: 'tests/data/default.yml' },
        { name: 'demo', path: 'tests/data/demo.yml' },
        { name: 'sg/foo', path: 'tests/data/sg/foo.yml' },
      ]);
    });

    it('defaults ref to master when omitted', async () => {
      const fetchMock = mockFetchSequence(
        { ok: true, json: async () => ({ sha: 'commit-sha' }) },
        { ok: true, json: async () => ({ tree: [] }) },
      );

      await service.listTestDataProfiles(1, 'repo-a', 1);

      expect(fetchMock).toHaveBeenNthCalledWith(
        1,
        'https://api.github.com/repos/my-org/repo-a/commits/master',
        expect.any(Object),
      );
    });

    it('returns empty array when ref commit is not found', async () => {
      mockFetchSequence({ ok: false, status: 404, text: async () => 'Not Found' });

      const result = await service.listTestDataProfiles(1, 'repo-a', 1, 'missing-branch');
      expect(result).toEqual([]);
    });

    it('returns empty array when git tree is not found', async () => {
      mockFetchSequence(
        { ok: true, json: async () => ({ sha: 'commit-sha' }) },
        { ok: false, status: 404, text: async () => 'Not Found' },
      );

      const result = await service.listTestDataProfiles(1, 'repo-a', 1, 'main');
      expect(result).toEqual([]);
    });

    it('returns empty array when tree has no tests/data yml files', async () => {
      mockFetchSequence(
        { ok: true, json: async () => ({ sha: 'commit-sha' }) },
        { ok: true, json: async () => ({ tree: [{ path: 'src/main.ts', type: 'blob' }] }) },
      );

      const result = await service.listTestDataProfiles(1, 'repo-a', 1, 'main');
      expect(result).toEqual([]);
    });

    it('throws BadRequestException when PAT is not configured', async () => {
      usersService.resolveGithubToken.mockResolvedValue(null);

      await expect(service.listTestDataProfiles(1, 'repo-a', 1)).rejects.toThrow(BadRequestException);
      await expect(service.listTestDataProfiles(1, 'repo-a', 1)).rejects.toThrow('GitHub PAT not configured');
    });

    it('sorts default profile first', async () => {
      mockFetchSequence(
        { ok: true, json: async () => ({ sha: 'commit-sha' }) },
        {
          ok: true,
          json: async () => ({
            tree: [
              { path: 'tests/data/zebra.yml', type: 'blob' },
              { path: 'tests/data/default.yml', type: 'blob' },
              { path: 'tests/data/alpha.yml', type: 'blob' },
            ],
          }),
        },
      );

      const result = await service.listTestDataProfiles(1, 'repo-a', 1, 'main');
      expect(result.map((profile) => profile.name)).toEqual(['default', 'alpha', 'zebra']);
    });
  });

  describe('getWorkflowRunAttempt()', () => {
    it('reads run_started_at for the requested attempt', async () => {
      const fetchMock = mockFetchSequence({
        ok: true,
        json: async () => ({ run_started_at: '2026-01-02T09:50:00Z', run_attempt: 2 }),
      });

      const result = await service.getWorkflowRunAttempt('testsaurus', 'qa-workflows', 'ghp_test', '555', 2);

      expect(result.runStartedAt?.toISOString()).toBe('2026-01-02T09:50:00.000Z');
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/testsaurus/qa-workflows/actions/runs/555/attempts/2',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }),
        }),
      );
    });

    it('returns null when the attempt has no start time', async () => {
      mockFetchSequence({
        ok: true,
        json: async () => ({ run_attempt: 2 }),
      });

      await expect(service.getWorkflowRunAttempt('testsaurus', 'qa-workflows', 'ghp_test', '555', 2))
        .resolves.toEqual({ runStartedAt: null });
    });
  });
});
