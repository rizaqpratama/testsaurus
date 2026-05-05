import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ProjectsService } from './projects.service';
import { Project } from './project.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { User } from '../users/user.entity';

const fixedDate = new Date('2026-04-14T10:46:04.332Z');

const mockProject = (overrides: Partial<Project> = {}): Project =>
  ({ id: 10, name: 'Test Project', slug: 'test-project', color: '#fff', description: null, tcPrefix: null, createdAt: fixedDate, updatedAt: fixedDate, ...overrides } as Project);

const mockUser = (isSuperAdmin = false): User =>
  ({ id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin, picture: null, jiraToken: null, jiraBaseUrl: null, confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null, createdAt: new Date(), updatedAt: new Date(), projectMembers: [] } as User);

const makeMockRepo = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  save: jest.fn(),
  remove: jest.fn(),
  create: jest.fn((d) => ({ ...d, id: 10, createdAt: new Date(), updatedAt: new Date() })),
  createQueryBuilder: jest.fn(() => ({
    innerJoin: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
    getRawMany: jest.fn().mockResolvedValue([]),
    getRawOne: jest.fn().mockResolvedValue(null),
    limit: jest.fn().mockReturnThis(),
  })),
});

describe('ProjectsService', () => {
  let service: ProjectsService;
  let projectRepo: ReturnType<typeof makeMockRepo>;
  let tcRepo: ReturnType<typeof makeMockRepo>;
  let runRepo: ReturnType<typeof makeMockRepo>;
  let runItemRepo: ReturnType<typeof makeMockRepo>;
  let tagRepo: ReturnType<typeof makeMockRepo>;
  let folderRepo: ReturnType<typeof makeMockRepo>;
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };

  beforeEach(async () => {
    jest.resetAllMocks();
    projectRepo = makeMockRepo();
    tcRepo = makeMockRepo();
    runRepo = makeMockRepo();
    runItemRepo = makeMockRepo();
    tagRepo = makeMockRepo();
    folderRepo = makeMockRepo();
    const suiteRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
      create: jest.fn((d) => ({ ...d, id: 1, createdAt: new Date(), updatedAt: new Date() })),
    };
    cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), del: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: getRepositoryToken(TestCase), useValue: tcRepo },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunItem), useValue: runItemRepo },
        { provide: getRepositoryToken(Tag), useValue: tagRepo },
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: getRepositoryToken(TestSuite), useValue: suiteRepo },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();

    service = module.get<ProjectsService>(ProjectsService);
  });

  describe('findAll()', () => {
    it('returns all projects for super-admin', async () => {
      projectRepo.find.mockResolvedValue([mockProject()]);

      const result = await service.findAll(mockUser(true));

      expect(projectRepo.find).toHaveBeenCalledWith({ order: { createdAt: 'ASC' } });
      expect(result).toHaveLength(1);
    });

    it('uses inner join for non-super-admin users', async () => {
      const qb = projectRepo.createQueryBuilder();
      jest.spyOn(projectRepo, 'createQueryBuilder').mockReturnValue(qb);
      qb.getMany.mockResolvedValue([mockProject()]);
      cache.get.mockImplementation((key: string) => {
        if (key === 'projects:gen') return Promise.resolve(null);
        return Promise.resolve(null); // cache miss for projects
      });

      await service.findAll(mockUser(false));

      expect(qb.innerJoin).toHaveBeenCalled();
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
    it('returns cached stats when available', async () => {
      const cached = { testCases: { total: 5 }, testRuns: { total: 2 } } as any;
      cache.get.mockResolvedValueOnce(cached);

      const result = await service.getStats(10);

      expect(result).toEqual(cached);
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
