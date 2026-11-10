import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { GetProjectExecutionOverviewUseCase } from '../src/test-execution/features/get-project-execution-overview/get-project-execution-overview.use-case';
import { bumpProjectsGeneration } from '../src/test-management/domain/project-rules';
import { CreateProjectUseCase } from '../src/test-management/features/create-project/create-project.use-case';
import { DeleteProjectUseCase } from '../src/test-management/features/delete-project/delete-project.use-case';
import { GetProjectOverviewUseCase } from '../src/test-management/features/get-project-overview/get-project-overview.use-case';
import { GetProjectUseCase } from '../src/test-management/features/get-project/get-project.use-case';
import { ListProjectsUseCase } from '../src/test-management/features/list-projects/list-projects.use-case';
import { UpdateProjectUseCase } from '../src/test-management/features/update-project/update-project.use-case';
import { ProjectExecutionOverviewRegistry } from '../src/test-management/public/project-execution-overview.registry';

import { IdentityPrincipal as User } from '../src/identity/public/identity.types';
import { Folder } from '../src/test-management/domain/folder.entity';
import { Project } from '../src/test-management/domain/project.entity';
import { Tag } from '../src/test-management/domain/tag.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { TestRunExecution } from '../src/test-execution/domain/test-run-execution.entity';
import { TestRunItem } from '../src/test-execution/domain/test-run-item.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';

const fixedDate = new Date('2026-04-14T10:46:04.332Z');

const mockProject = (overrides: Partial<Project> = {}): Project =>
  ({ id: 10, name: 'Test Project', slug: 'test-project', color: '#fff', description: null, tcPrefix: null, createdAt: fixedDate, updatedAt: fixedDate, ...overrides } as Project);

const mockUser = (isSuperAdmin = false): User =>
  ({ id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin, picture: null, jiraToken: null, confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null, createdAt: new Date(), updatedAt: new Date(), projectMembers: [] } as User);

const makeMockRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  create: vi.fn((d) => ({ ...d, id: 10, createdAt: new Date(), updatedAt: new Date() })),
  createQueryBuilder: vi.fn(() => ({
    innerJoin: vi.fn().mockReturnThis(),
    leftJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    addGroupBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    getMany: vi.fn().mockResolvedValue([]),
    getRawMany: vi.fn().mockResolvedValue([]),
    getRawOne: vi.fn().mockResolvedValue(null),
    limit: vi.fn().mockReturnThis(),
  })),
});

describe('Catalog project slices', () => {
  let service: any;
  let identity: { getUserProjectIds: ReturnType<typeof vi.fn<(...args: any[]) => Promise<number[]>>> };
  let projectRepo: ReturnType<typeof makeMockRepo>;
  let tcRepo: ReturnType<typeof makeMockRepo>;
  let runRepo: ReturnType<typeof makeMockRepo>;
  let executionRepo: ReturnType<typeof makeMockRepo>;
  let runItemRepo: ReturnType<typeof makeMockRepo>;
  let tagRepo: ReturnType<typeof makeMockRepo>;
  let folderRepo: ReturnType<typeof makeMockRepo>;
  let cache: { get: vi.Mock; set: vi.Mock; del: vi.Mock };

  beforeEach(async () => {
    vi.resetAllMocks();
    identity = { getUserProjectIds: vi.fn().mockResolvedValue([10]) };
    projectRepo = makeMockRepo();
    tcRepo = makeMockRepo();
    runRepo = makeMockRepo();
    executionRepo = makeMockRepo();
    tcRepo.find.mockResolvedValue([]);
    runItemRepo = makeMockRepo();
    tagRepo = makeMockRepo();
    folderRepo = makeMockRepo();
    const suiteRepo = {
      findOne: vi.fn(),
      save: vi.fn(),
      create: vi.fn((d) => ({ ...d, id: 1, createdAt: new Date(), updatedAt: new Date() })),
    };
    cache = { get: vi.fn().mockResolvedValue(null), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListProjectsUseCase, GetProjectUseCase, CreateProjectUseCase, UpdateProjectUseCase, DeleteProjectUseCase, GetProjectOverviewUseCase, ProjectExecutionOverviewRegistry, GetProjectExecutionOverviewUseCase,
        { provide: IdentityFacade, useValue: identity },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(TestCase), useValue: tcRepo },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunExecution), useValue: executionRepo },
        { provide: getRepositoryToken(TestRunItem), useValue: runItemRepo },
        { provide: getRepositoryToken(Tag), useValue: tagRepo },
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: getRepositoryToken(TestSuite), useValue: suiteRepo },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();

    module.get(ProjectExecutionOverviewRegistry).register((projectId) => module.get(GetProjectExecutionOverviewUseCase).execute({ projectId }));
    service = {
      findAll: (user: any) => module.get(ListProjectsUseCase).execute({ user }),
      findOne: (id: any) => module.get(GetProjectUseCase).execute({ id }),
      create: (dto: any) => module.get(CreateProjectUseCase).execute({ dto }),
      update: (id: any, dto: any) => module.get(UpdateProjectUseCase).execute({ id, dto }),
      remove: (id: any) => module.get(DeleteProjectUseCase).execute({ id }),
      getStats: (projectId: any) => module.get(GetProjectOverviewUseCase).execute({ projectId }),
      bumpProjectsGen: () => bumpProjectsGeneration(cache as any),
    };
  });

  describe('findAll()', () => {
    it('returns and caches an empty list without querying projects when Identity reports no memberships', async () => {
      identity.getUserProjectIds.mockResolvedValue([]);
      expect(await service.findAll(mockUser(false))).toEqual([]);
      expect(identity.getUserProjectIds).toHaveBeenCalledWith(5);
      expect(projectRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(cache.set).toHaveBeenCalledWith('projects:user:5:v0', [], 300_000);
    });

    it('returns all projects for super-admin', async () => {
      projectRepo.find.mockResolvedValue([mockProject()]);

      const result = await service.findAll(mockUser(true));

      expect(projectRepo.find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(result).toHaveLength(1);
    });

    it('filters projects using Identity membership for non-super-admin users', async () => {
      const qb = projectRepo.createQueryBuilder();
      vi.spyOn(projectRepo, 'createQueryBuilder').mockReturnValue(qb);
      qb.getMany.mockResolvedValue([mockProject()]);
      cache.get.mockImplementation((key: string) => {
        if (key === 'projects:gen') return Promise.resolve(null);
        return Promise.resolve(null); // cache miss for projects
      });

      await service.findAll(mockUser(false));

      expect(qb.where).toHaveBeenCalledWith('p.id IN (:...projectIds)', { projectIds: [10] });
    });

    it('returns cached projects when cache hit', async () => {
      cache.get.mockImplementation((key: string) => {
        if (key === 'projects:gen') return Promise.resolve(null);
        return Promise.resolve([mockProject()]);
      });

      const result = await service.findAll(mockUser(true));

      expect(result).toEqual([mockProject()]);
      expect(projectRepo.find).not.toHaveBeenCalled();
    });
  });

  describe('findOne()', () => {
    it('returns project when found', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());

      const result = await service.findOne(10);

      expect(result).toEqual(mockProject());
    });

    it('throws NotFoundException when not found', async () => {
      projectRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create()', () => {
    it('auto-generates slug from name', async () => {
      projectRepo.findOne.mockResolvedValue(null);
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      const result = await service.create({ name: 'My New Project' });

      expect(result.slug).toBe('my-new-project');
    });

    it('uses provided slug when given', async () => {
      projectRepo.findOne.mockResolvedValue(null);
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      const result = await service.create({ name: 'My Project', slug: 'custom-slug' });

      expect(result.slug).toBe('custom-slug');
    });

    it('throws ConflictException when name already exists', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject({ name: 'Test Project' }));

      await expect(service.create({ name: 'Test Project' })).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when slug already exists', async () => {
      projectRepo.findOne.mockResolvedValueOnce(mockProject());  // name OR slug conflict

      await expect(service.create({ name: 'Another Project', slug: 'test-project' })).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException when tcPrefix already in use', async () => {
      projectRepo.findOne
        .mockResolvedValueOnce(null)   // name + slug
        .mockResolvedValueOnce(mockProject({ tcPrefix: 'TCP' }));  // prefix

      await expect(service.create({ name: 'X', tcPrefix: 'TCP' })).rejects.toThrow(ConflictException);
    });

    it('bumps projects:gen cache after creation', async () => {
      projectRepo.findOne.mockResolvedValue(null);
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      await service.create({ name: 'New' });

      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });
  });

  describe('update()', () => {
    it('regenerates slug when name changes', async () => {
      projectRepo.findOne
        .mockResolvedValueOnce(mockProject({ name: 'Old Name' }))
        .mockResolvedValueOnce(null); // no name conflict
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      const result = await service.update(10, { name: 'Renamed' });

      expect(result.slug).toBe('renamed');
    });

    it('normalizes empty tcPrefix to null', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      await service.update(10, { tcPrefix: '' } as any);

      const saved = projectRepo.save.mock.calls[0][0];
      expect(saved.tcPrefix).toBeNull();
    });

    it('throws ConflictException on name conflict during update', async () => {
      projectRepo.findOne
        .mockResolvedValueOnce(mockProject({ id: 10, name: 'Original' }))
        .mockResolvedValueOnce(mockProject({ id: 99, name: 'Conflict' }));

      await expect(service.update(10, { name: 'Conflict' })).rejects.toThrow(ConflictException);
    });

    it('throws ConflictException on tcPrefix conflict during update', async () => {
      projectRepo.findOne
        .mockResolvedValueOnce(mockProject({ id: 10 }))  // findOne(id)
        .mockResolvedValueOnce(mockProject({ id: 99, tcPrefix: 'TCP' })); // prefix conflict

      await expect(service.update(10, { tcPrefix: 'TCP' } as any)).rejects.toThrow(ConflictException);
    });

    it('bumps projects:gen after update', async () => {
      projectRepo.findOne
        .mockResolvedValueOnce(mockProject())
        .mockResolvedValueOnce(null); // no name conflict
      projectRepo.save.mockImplementation((p) => Promise.resolve(p));

      await service.update(10, { name: 'Updated' });

      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });
  });

  describe('remove()', () => {
    it('deletes project and bumps gen', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      projectRepo.remove.mockResolvedValue(undefined);

      await service.remove(10);

      expect(projectRepo.remove).toHaveBeenCalledWith(mockProject());
      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });

    it('throws NotFoundException when project not found', async () => {
      projectRepo.findOne.mockResolvedValue(null);

      await expect(service.remove(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getStats()', () => {
    it('reads fresh statistics even when the former stats cache contains stale results', async () => {
      cache.get.mockResolvedValue({ testCases: { total: 999 } });
      projectRepo.findOne.mockResolvedValue(mockProject());
      const result = await service.getStats(10);
      expect(result.testCases.total).toBe(0);
      expect(cache.get).not.toHaveBeenCalled();
      expect(cache.set).not.toHaveBeenCalled();
      expect(result.calculatedAt).toEqual(expect.any(String));
    });

    it('uses only eligible categories and applies both source eligibility predicates', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      const builders = [tcRepo.createQueryBuilder(), tcRepo.createQueryBuilder(), tcRepo.createQueryBuilder()];
      builders[2].getRawMany.mockResolvedValue([
        { category: 'auto', count: '40' }, { category: 'stale', count: '84' }, { category: 'manual', count: '1' },
        { category: 'skipped', count: '100' }, { category: null, count: '2' },
      ]);
      tcRepo.createQueryBuilder.mockReturnValueOnce(builders[0]).mockReturnValueOnce(builders[1]).mockReturnValueOnce(builders[2]);
      const result = await service.getStats(10);
      expect(result.coverage).toMatchObject({ autoCount: 40, staleCount: 84, manualCount: 1, eligibleCount: 125, coveragePercent: 32 });
      expect(builders[2].andWhere).toHaveBeenCalledWith('tc.status = :status', { status: 'active' });
      expect(builders[2].andWhere).toHaveBeenCalledWith('tc.isEmbedded = false');
      expect(builders[2].andWhere).toHaveBeenCalledWith('tc.priority IN (:...priorities)', { priorities: ['high', 'medium'] });
      expect(builders[2].andWhere).toHaveBeenCalledWith('tc.automationTestCoverage IN (:...categories)', { categories: ['auto', 'modified', 'stale', 'manual'] });
    });

    it('reports unavailable coverage for an empty eligible population', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      expect((await service.getStats(10)).coverage).toMatchObject({ eligibleCount: 0, autoCount: 0, coveragePercent: null });
    });

    it('counts failed, pending, partial, and timed-out runs in the total', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      const qb = runRepo.createQueryBuilder();
      qb.getRawMany.mockResolvedValueOnce([
        { status: 'failed', count: '1' }, { status: 'pending', count: '2' },
        { status: 'partial', count: '3' }, { status: 'timed_out', count: '4' },
        { status: 'completed', count: '5' },
      ]).mockResolvedValue([]);
      runRepo.createQueryBuilder.mockReturnValue(qb);
      expect((await service.getStats(10)).testRuns).toMatchObject({
        total: 15, byStatus: { failed: 1, pending: 2, partial: 3, timed_out: 4, completed: 5 },
      });
    });

    it('uses execution completion order and passed/failed/error outcomes for pass rate', async () => {
      projectRepo.findOne.mockResolvedValue(mockProject());
      const qb = executionRepo.createQueryBuilder();
      qb.getRawMany.mockResolvedValue([
        { id: '2', executionId: '22', name: 'Latest', createdAt: fixedDate, finishedAt: fixedDate, passCount: '0', failCount: '0', errorCount: '0' },
        { id: '1', executionId: '21', name: 'Previous', createdAt: fixedDate, finishedAt: fixedDate, passCount: '8', failCount: '1', errorCount: '1' },
      ]);
      executionRepo.createQueryBuilder.mockReturnValue(qb);
      const trend = (await service.getStats(10)).testRuns.passRateTrend;
      expect(trend.map(x => x.executionId)).toEqual([21, 22]);
      expect(trend[0]).toMatchObject({ passRate: 80, executedCount: 10 });
      expect(trend[1].passRate).toBeNull();
      expect(qb.orderBy).toHaveBeenCalledWith('e.finishedAt', 'DESC');
      expect(qb.limit).toHaveBeenCalledWith(5);
    });

    it('calls findOne to verify project exists before computing stats', async () => {
      cache.get.mockResolvedValue(null);
      projectRepo.findOne.mockResolvedValue(mockProject());

      await service.getStats(10);

      expect(projectRepo.findOne).toHaveBeenCalledWith({ where: { id: 10 } });
    });
  });

  describe('bumpProjectsGen()', () => {
    it('sets the projects gen cache marker', async () => {
      await service.bumpProjectsGen();

      expect(cache.set).toHaveBeenCalledWith('projects:gen', expect.any(Number), 3_600_000);
    });
  });
});
