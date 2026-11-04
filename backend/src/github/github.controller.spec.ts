import { ProjectOwnershipRegistry } from '../identity/public/project-ownership.registry';
import { Test, TestingModule } from '@nestjs/testing';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';
import { IdentityPrincipal as User } from '../identity/public/identity.types';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { IdentityFacade } from '../identity/public/identity.facade';

describe('GithubController', () => {
  let controller: GithubController;
  let service: {
    listRepos: vi.Mock;
    listWorkflows: vi.Mock;
    listBranches: vi.Mock;
    listTestDataProfiles: vi.Mock;
  };

  const mockUser = { id: 1, auth0Sub: 'sub|123' } as User;
  const mockReq = { user: mockUser };

  beforeEach(async () => {
    service = {
      listRepos: vi.fn(),
      listWorkflows: vi.fn(),
      listBranches: vi.fn(),
      listTestDataProfiles: vi.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GithubController],
      providers: [ProjectOwnershipRegistry,
        { provide: GithubService, useValue: service },
        { provide: DataSource, useValue: { getRepository: vi.fn() } },
        { provide: IdentityFacade, useValue: { getUserProjectRoles: vi.fn() } },
        Reflector,
      ],
    }).compile();

    controller = module.get<GithubController>(GithubController);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('listRepos', () => {
    it('calls service.listRepos with projectId and userId', async () => {
      const expected = [{ name: 'repo-a', fullName: 'my-org/repo-a', owner: 'my-org', private: true }];
      service.listRepos.mockResolvedValue(expected);

      const result = await controller.listRepos(5, mockReq as any);

      expect(result).toBe(expected);
      expect(service.listRepos).toHaveBeenCalledWith(5, 1);
    });
  });

  describe('listWorkflows', () => {
    it('calls service.listWorkflows with projectId, repoName, and userId', async () => {
      const expected = [{ id: 1, name: 'CI', path: '.github/workflows/ci.yml', state: 'active' }];
      service.listWorkflows.mockResolvedValue(expected);

      const result = await controller.listWorkflows(5, { repoName: 'repo-a' }, mockReq as any);

      expect(result).toBe(expected);
      expect(service.listWorkflows).toHaveBeenCalledWith(5, 'repo-a', 1, undefined);
    });
  });

  describe('listTestDataProfiles', () => {
    it('calls service.listTestDataProfiles with projectId, repoName, ref, and userId', async () => {
      const expected = [{ name: 'demo', path: 'tests/data/demo.yml' }];
      service.listTestDataProfiles.mockResolvedValue(expected);

      const result = await controller.listTestDataProfiles(
        5,
        { repoName: 'repo-a', ref: 'develop' },
        mockReq as any,
      );

      expect(result).toBe(expected);
      expect(service.listTestDataProfiles).toHaveBeenCalledWith(5, 'repo-a', 1, 'develop');
    });

    it('defaults ref to master when omitted', async () => {
      service.listTestDataProfiles.mockResolvedValue([]);

      await controller.listTestDataProfiles(5, { repoName: 'repo-a' }, mockReq as any);

      expect(service.listTestDataProfiles).toHaveBeenCalledWith(5, 'repo-a', 1, 'master');
    });
  });

  describe('listBranches', () => {
    it('calls service.listBranches with projectId, repoName, and userId', async () => {
      const expected = [{ name: 'main', commitSha: 'abc123', protected: true }];
      service.listBranches.mockResolvedValue(expected);

      const result = await controller.listBranches(5, { repoName: 'repo-a' }, mockReq as any);

      expect(result).toBe(expected);
      expect(service.listBranches).toHaveBeenCalledWith(5, 'repo-a', 1);
    });
  });
});
