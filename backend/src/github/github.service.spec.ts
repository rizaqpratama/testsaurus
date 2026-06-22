import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  BadRequestException,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { GithubService } from './github.service';
import { Project } from '../projects/project.entity';
import { UsersService } from '../users/users.service';

describe('GithubService', () => {
  let service: GithubService;
  let usersService: { resolveGithubToken: vi.Mock };
  let projectRepo: { findOne: vi.Mock };

  beforeEach(async () => {
    usersService = { resolveGithubToken: vi.fn() };
    projectRepo = { findOne: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubService,
        { provide: UsersService, useValue: usersService },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
      ],
    }).compile();

    service = module.get<GithubService>(GithubService);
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

    it('filters repos to the configured owner and maps fields', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => [
          { name: 'repo-a', full_name: 'my-org/repo-a', owner: { login: 'my-org' }, private: true },
          { name: 'repo-b', full_name: 'my-org/repo-b', owner: { login: 'my-org' }, private: false },
          { name: 'other', full_name: 'other-org/other', owner: { login: 'other-org' }, private: false },
        ],
      } as any);

      const result = await service.listRepos(1, 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true });
      expect(result[1]).toEqual({ name: 'repo-b', fullName: 'my-org/repo-b', owner: 'my-org', private: false });
      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/user/repos?per_page=100&affiliation=owner,collaborator',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });

    it('returns empty array when GitHub returns no repos', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => [] } as any);

      const result = await service.listRepos(1, 1);
      expect(result).toEqual([]);
    });

    it('throws UnauthorizedException on GitHub 401', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 401, text: async () => 'Bad credentials' } as any);

      await expect(service.listRepos(1, 1)).rejects.toThrow(UnauthorizedException);
    });

    it('throws HttpException 429 on 403 with rate limit body', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 403, text: async () => 'API rate limit exceeded' } as any);

      await expect(service.listRepos(1, 1)).rejects.toMatchObject({
        status: 429,
      });
    });

    it('throws UnauthorizedException on 403 without rate limit', async () => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 403, text: async () => 'Forbidden' } as any);

      await expect(service.listRepos(1, 1)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('listWorkflows()', () => {
    beforeEach(() => {
      usersService.resolveGithubToken.mockResolvedValue('ghp_test');
      projectRepo.findOne.mockResolvedValue({ id: 1, githubRepoOwner: 'my-org' });
    });

    it('maps workflow fields correctly', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        json: async () => ({
          workflows: [
            { id: 101, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' },
            { id: 102, name: 'Release', path: '.github/workflows/release.yml', state: 'disabled_manually' },
          ],
        }),
      } as any);

      const result = await service.listWorkflows(1, 'repo-a', 1);

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ id: 101, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' });
      expect(result[1]).toEqual({ id: 102, name: 'Release', path: '.github/workflows/release.yml', state: 'disabled_manually' });
    });

    it('returns empty array when workflows property is absent', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({}) } as any);

      const result = await service.listWorkflows(1, 'repo-a', 1);
      expect(result).toEqual([]);
    });

    it('throws NotFoundException on GitHub 404', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 404, text: async () => 'Not Found' } as any);

      await expect(service.listWorkflows(1, 'missing-repo', 1)).rejects.toThrow(NotFoundException);
    });

    it('encodes owner and repo name in the URL', async () => {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ workflows: [] }) } as any);

      await service.listWorkflows(1, 'repo with spaces', 1);

      expect(fetchMock).toHaveBeenCalledWith(
        'https://api.github.com/repos/my-org/repo%20with%20spaces/actions/workflows',
        expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer ghp_test' }) }),
      );
    });
  });
});
