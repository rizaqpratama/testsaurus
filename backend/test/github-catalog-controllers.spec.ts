import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { ProjectOwnershipRegistry } from '../src/identity/public/project-ownership.registry';
import { ListGithubBranchesController } from '../src/test-management/features/list-github-branches/list-github-branches.controller';
import { ListGithubBranchesUseCase } from '../src/test-management/features/list-github-branches/list-github-branches.use-case';
import { ListGithubRepositoriesController } from '../src/test-management/features/list-github-repositories/list-github-repositories.controller';
import { ListGithubRepositoriesUseCase } from '../src/test-management/features/list-github-repositories/list-github-repositories.use-case';
import { ListGithubTestDataProfilesController } from '../src/test-management/features/list-github-test-data-profiles/list-github-test-data-profiles.controller';
import { ListGithubTestDataProfilesUseCase } from '../src/test-management/features/list-github-test-data-profiles/list-github-test-data-profiles.use-case';
import { ListGithubWorkflowsController } from '../src/test-management/features/list-github-workflows/list-github-workflows.controller';
import { ListGithubWorkflowsUseCase } from '../src/test-management/features/list-github-workflows/list-github-workflows.use-case';

describe('GithubController', () => {
  let controller: { listRepos: ListGithubRepositoriesController['listRepos']; listWorkflows: ListGithubWorkflowsController['listWorkflows']; listBranches: ListGithubBranchesController['listBranches']; listTestDataProfiles: ListGithubTestDataProfilesController['listTestDataProfiles'] };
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
      controllers: [ListGithubRepositoriesController, ListGithubWorkflowsController, ListGithubBranchesController, ListGithubTestDataProfilesController],
      providers: [ProjectOwnershipRegistry,
        { provide: ListGithubRepositoriesUseCase, useValue: { execute: ({ projectId, userId, repoName, ref }: any) => service.listRepos(projectId, userId) } },
        { provide: ListGithubWorkflowsUseCase, useValue: { execute: ({ projectId, userId, repoName, ref }: any) => service.listWorkflows(projectId, repoName, userId, ref) } },
        { provide: ListGithubBranchesUseCase, useValue: { execute: ({ projectId, userId, repoName, ref }: any) => service.listBranches(projectId, repoName, userId) } },
        { provide: ListGithubTestDataProfilesUseCase, useValue: { execute: ({ projectId, userId, repoName, ref }: any) => service.listTestDataProfiles(projectId, repoName, userId, ref) } },
        { provide: DataSource, useValue: { getRepository: vi.fn() } },
        { provide: IdentityFacade, useValue: { getUserProjectRoles: vi.fn() } },
        Reflector,
      ],
    }).compile();

    controller = {
      listRepos: module.get(ListGithubRepositoriesController).listRepos.bind(module.get(ListGithubRepositoriesController)),
      listWorkflows: module.get(ListGithubWorkflowsController).listWorkflows.bind(module.get(ListGithubWorkflowsController)),
      listBranches: module.get(ListGithubBranchesController).listBranches.bind(module.get(ListGithubBranchesController)),
      listTestDataProfiles: module.get(ListGithubTestDataProfilesController).listTestDataProfiles.bind(module.get(ListGithubTestDataProfilesController))
    };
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
