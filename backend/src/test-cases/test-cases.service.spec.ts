import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { TestCasesService } from './test-cases.service';
import { TestCase } from './test-case.entity';
import { TestCaseMetadata } from './test-case-metadata.entity';
import { Tag } from '../tags/tag.entity';
import { Folder } from '../folders/folder.entity';
import { Project } from '../projects/project.entity';
import { User } from '../users/user.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const mockTc = (overrides: Partial<TestCase> = {}): TestCase =>
  ({ id: 1, title: 'Test Case', content: 'Given I am a user', refId: 'TC-1', status: 'draft', priority: 'medium', isEmbedded: false, folderId: 1, projectId: 10, tags: [], metadata: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestCase);

const mockUser = (isSuperAdmin = false): User =>
  ({ id: 5, email: 't@t.com', name: 'T', auth0Sub: 'auth0|1', isSuperAdmin, picture: null, jiraToken: null, jiraBaseUrl: null, confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null, createdAt: new Date(), updatedAt: new Date(), projectMembers: [] } as User);

const sharedQueryBuilder = {
  leftJoinAndSelect: vi.fn().mockReturnThis(),
  leftJoin: vi.fn().mockReturnThis(),
  andWhere: vi.fn().mockReturnThis(),
  where: vi.fn().mockReturnThis(),
  orderBy: vi.fn().mockReturnThis(),
  skip: vi.fn().mockReturnThis(),
  take: vi.fn().mockReturnThis(),
  getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
};

const makeRepo = () => ({
  find: vi.fn(),
  findOne: vi.fn(),
  save: vi.fn(),
  remove: vi.fn(),
  create: vi.fn((d) => d),
  findByIds: vi.fn(),
  createQueryBuilder: vi.fn(() => ({ ...sharedQueryBuilder })),
});

describe('TestCasesService', () => {
  let service: TestCasesService;
  let repo: ReturnType<typeof makeRepo>;
  let metaRepo: ReturnType<typeof makeRepo>;
  let tagRepo: ReturnType<typeof makeRepo>;
  let folderRepo: ReturnType<typeof makeRepo>;
  let dataSource: { transaction: vi.Mock; getRepository: vi.Mock };
  let cache: { get: vi.Mock; set: vi.Mock; del: vi.Mock };
  let embeddingService: { scheduleEmbed: vi.Mock; isEnabled: vi.Mock };
  let semanticSearchService: { isEnabled: vi.Mock };
  let auditLog: { log: vi.Mock };
  let entityManager: { create: vi.Mock; save: vi.Mock; findOne: vi.Mock; find: vi.Mock; update: vi.Mock };

  beforeEach(async () => {
    repo = makeRepo();
    metaRepo = makeRepo();
    tagRepo = makeRepo();
    folderRepo = makeRepo();
    cache = { get: vi.fn(), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) };
    entityManager = {
      create: vi.fn((_entity, data) => data),
      save: vi.fn(async (entityOrTarget: any, maybeEntity?: any) => {
        const payload = maybeEntity ?? entityOrTarget;
        if (Array.isArray(payload)) return payload;
        if (payload?.tcPrefix) return payload;
        return { ...payload, id: payload?.id ?? 1 };
      }),
      findOne: vi.fn(),
      find: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: vi.fn(async (cb) => cb(entityManager)),
      getRepository: vi.fn().mockReturnValue({ find: vi.fn().mockResolvedValue([]) }),
    };
    embeddingService = { scheduleEmbed: vi.fn(), isEnabled: vi.fn().mockReturnValue(false) };
    semanticSearchService = { isEnabled: vi.fn().mockReturnValue(false) };
    auditLog = { log: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestCasesService,
        { provide: getRepositoryToken(TestCase), useValue: repo },
        { provide: getRepositoryToken(TestCaseMetadata), useValue: metaRepo },
        { provide: getRepositoryToken(Tag), useValue: tagRepo },
        { provide: getRepositoryToken(Folder), useValue: folderRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: 'EmbeddingService', useValue: embeddingService },
        { provide: 'SemanticSearchService', useValue: semanticSearchService },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<TestCasesService>(TestCasesService);
  });

  describe('findOne()', () => {
    it('returns test case when found', async () => {
      repo.findOne.mockResolvedValue(mockTc());

      const result = await service.findOne(1);

      expect(result).toEqual(mockTc());
    });

    it('throws NotFoundException when not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('search() — project-scoped', () => {
    it('returns cached results on cache hit', async () => {
      const cached = { data: [mockTc()], meta: { page: 1, limit: 20, total: 1, pages: 1 } } as any;
      cache.get.mockImplementation((key: string) => {
        if (key.startsWith('tc:gen:')) return Promise.resolve(0);
        return Promise.resolve(cached);
      });

      const result = await service.search({ projectId: 10 }, null);

      expect(result).toEqual(cached);
      expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('queries DB and caches on cache miss', async () => {
      // Return null for all cache keys so the service falls through to DB
      cache.get.mockResolvedValue(null);
      const qb = repo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[mockTc()], 1]);

      const result = await service.search({ projectId: 10 }, null) as any;

      expect(result.data).toHaveLength(1);
      expect(cache.set).toHaveBeenCalled();
    });

    it('applies folderId filter', async () => {
      cache.get.mockResolvedValue(null);
      const qb = repo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.search({ projectId: 10, folderId: 5 }, null);

      expect(qb.andWhere).toHaveBeenCalled();
    });

    it('applies exact tcRef filter', async () => {
      cache.get.mockResolvedValue(null);
      const qb = repo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.search({ projectId: 10, tcRef: 'MM-47' }, null);

      expect(qb.andWhere).toHaveBeenCalledWith('tc.refId = :tcRef', { tcRef: 'MM-47' });
    });

    it('includes tcRef in project cache key', async () => {
      cache.get.mockResolvedValue(null);
      const qb = repo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.search({ projectId: 10, tcRef: 'MM-47' }, null);

      const cacheGetCalls = cache.get.mock.calls.map((call) => String(call[0]));
      expect(cacheGetCalls.some((key) => key.includes(':rMM-47:'))).toBe(true);
    });
  });

  describe('search() — global search', () => {
    it('returns empty for non-super-admin with no project memberships', async () => {
      dataSource.getRepository.mockReturnValue({ find: vi.fn().mockResolvedValue([]) });

      const result = await service.search({}, mockUser(false)) as any;

      expect(result.data).toEqual([]);
    });

    it('allows super-admin to search globally', async () => {
      cache.get.mockResolvedValue(null);
      const qb = repo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[mockTc()], 1]);

      const result = await service.search({ q: 'test' }, mockUser(true)) as any;

      expect(result.data).toHaveLength(1);
    });
  });

  describe('create()', () => {
    it('throws NotFoundException when folder not found', async () => {
      folderRepo.findOne.mockResolvedValue(null);

      await expect(service.create(999, { title: 'TC' } as any, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('validates folder exists before creating', async () => {
      folderRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      entityManager.findOne.mockResolvedValue(null);
      repo.findOne.mockResolvedValue({ id: 1, title: 'New TC', content: '', refId: 'TC-1', status: 'draft', priority: 'medium', folderId: 1, projectId: 10, tags: [], metadata: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE });

      await service.create(1, { title: 'New TC', content: '' } as any, { id: null, sub: null });

      expect(folderRepo.findOne).toHaveBeenCalledWith({ where: { id: 1 } });
      expect(dataSource.transaction).toHaveBeenCalled();
    });
  });

  describe('createInProjectRoot()', () => {
    it('creates a normal non-embedded project test case with folderId null', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'TC', nextRefNumber: 0 });
      repo.findOne.mockResolvedValue({
        id: 1,
        title: 'Root TC',
        content: '',
        refId: 'TC-1',
        status: 'draft',
        priority: 'medium',
        isEmbedded: false,
        folderId: null,
        projectId: 10,
        tags: [],
        metadata: [],
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      });

      const result = await service.createInProjectRoot(10, { title: 'Root TC', content: '' } as any, { id: null, sub: null });

      expect(entityManager.create).toHaveBeenCalledWith(TestCase, expect.objectContaining({
        title: 'Root TC',
        folderId: null,
        projectId: 10,
        isEmbedded: false,
      }));
      expect(result.folderId).toBeNull();
      expect(result.projectId).toBe(10);
      expect(result.isEmbedded).toBe(false);
    });

    it('rolls back when metadata persistence fails', async () => {
      const error = new Error('duplicate key value violates unique constraint');
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'TC', nextRefNumber: 0 });
      entityManager.save.mockImplementation(async (entityOrTarget: any, maybeEntity?: any) => {
        const payload = maybeEntity ?? entityOrTarget;
        if (Array.isArray(payload)) {
          throw error;
        }
        if (payload?.tcPrefix) return payload;
        return { ...payload, id: payload?.id ?? 1 };
      });

      await expect(service.createInProjectRoot(10, {
        title: 'Root TC',
        content: '',
        metadata: [{ key: 'cucumberStudioId', value: 'scn-1' }],
      } as any, { id: null, sub: null })).rejects.toThrow(error);

      expect(repo.findOne).not.toHaveBeenCalled();
      expect(cache.del).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });
  });

  describe('remove()', () => {
    it('throws NotFoundException when test case not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });
  });

  describe('syncRefIds()', () => {
    it('throws NotFoundException when project not found', async () => {
      entityManager.findOne.mockResolvedValue(null);

      await expect(service.syncRefIds(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('rewrites refIds to the project prefix keeping the ref number', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 10 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 1, refId: 'OLD-1' },
          { id: 2, refId: 'OLD-2' },
          { id: 3, refId: 'NEW-3' },
        ])
        .mockResolvedValueOnce([]); // no external conflicts

      const result = await service.syncRefIds(10, { id: 5, sub: 'auth0|1' });

      expect(result).toEqual({
        projectId: 10,
        refIdPrefix: 'NEW',
        total: 3,
        updated: 2,
        alreadySynced: 1,
        conflicts: [],
      });
      // Phase 1: clear, phase 2: assign
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: expect.anything() }, { refId: null });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 1 }, { refId: 'NEW-1' });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 2 }, { refId: 'NEW-2' });
      expect(auditLog.log).toHaveBeenCalledTimes(2);
      expect(auditLog.log).toHaveBeenCalledWith('TestCase', 1, 10, 'updated', { id: 5, sub: 'auth0|1' }, {
        changes: { refId: { old: 'OLD-1', new: 'NEW-1' } },
      });
    });

    it('falls back to the TC prefix when project has no tcPrefix', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: null, nextRefNumber: 0 });
      entityManager.find
        .mockResolvedValueOnce([{ id: 7, refId: 'OLD-7' }])
        .mockResolvedValueOnce([]);

      const result = await service.syncRefIds(10, { id: null, sub: null });

      expect(result.refIdPrefix).toBe('TC');
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 7 }, { refId: 'TC-7' });
    });

    it('uses the row id when refId is missing or has no numeric suffix', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 0 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 4, refId: null },
          { id: 8, refId: 'weird' },
        ])
        .mockResolvedValueOnce([]);

      await service.syncRefIds(10, { id: null, sub: null });

      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 4 }, { refId: 'NEW-4' });
      expect(entityManager.update).toHaveBeenCalledWith(TestCase, { id: 8 }, { refId: 'NEW-8' });
    });

    it('reports conflicts instead of creating duplicate refIds', async () => {
      entityManager.findOne.mockResolvedValue({ id: 10, tcPrefix: 'NEW', nextRefNumber: 10 });
      entityManager.find
        .mockResolvedValueOnce([
          { id: 1, refId: 'NEW-3' },  // already synced, owns NEW-3
          { id: 2, refId: 'OLD-3' },  // would also become NEW-3 → in-project conflict
          { id: 3, refId: 'OLD-9' },  // NEW-9 taken by another project → external conflict
        ])
        .mockResolvedValueOnce([{ refId: 'NEW-9' }]);

      const result = await service.syncRefIds(10, { id: null, sub: null });

      expect(result.updated).toBe(0);
      expect(result.alreadySynced).toBe(1);
      expect(result.conflicts).toEqual([
        { id: 2, refId: 'OLD-3', target: 'NEW-3', reason: 'duplicate ref number within project' },
        { id: 3, refId: 'OLD-9', target: 'NEW-9', reason: 'ref id in use by another project' },
      ]);
      expect(entityManager.update).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('advances nextRefNumber past the highest synced number', async () => {
      const project = { id: 10, tcPrefix: 'NEW', nextRefNumber: 2 };
      entityManager.findOne.mockResolvedValue(project);
      entityManager.find
        .mockResolvedValueOnce([{ id: 1, refId: 'OLD-42' }])
        .mockResolvedValueOnce([]);

      await service.syncRefIds(10, { id: null, sub: null });

      expect(project.nextRefNumber).toBe(42);
      expect(entityManager.save).toHaveBeenCalledWith(Project, project);
    });
  });
});
