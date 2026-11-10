import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IdentityAuditFacade } from '../src/identity/public/identity-audit.facade';
import { Folder } from '../src/test-management/domain/folder.entity';
import { TestCaseMetadata } from '../src/test-management/domain/test-case-metadata.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { CountFolderTestCasesUseCase } from '../src/test-management/features/count-folder-test-cases/count-folder-test-cases.use-case';
import { CreateFolderUseCase } from '../src/test-management/features/create-folder/create-folder.use-case';
import { TestCaseTrasher } from '../src/test-management/domain/trash/test-case-trasher';
import { DeleteFolderUseCase } from '../src/test-management/features/delete-folder/delete-folder.use-case';
import { GetFolderUseCase } from '../src/test-management/features/get-folder/get-folder.use-case';
import { ListFoldersUseCase } from '../src/test-management/features/list-folders/list-folders.use-case';
import { ResolveFolderUseCase } from '../src/test-management/features/resolve-folder/resolve-folder.use-case';
import { UpdateFolderUseCase } from '../src/test-management/features/update-folder/update-folder.use-case';

describe('Catalog folder slices', () => {
  let service: any;
  let repo: Repository<Folder>;
  let cache: any;
  let auditLog: IdentityAuditFacade;

  const mockFolder = {
    id: 1,
    name: 'Root Folder',
    projectId: 1,
    position: 0,
    parentId: null,
    description: 'Test Description',
    background: 'Test Background',
  } as Folder;

  const mockRepo = {
    find: vi.fn(),
    findOne: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    remove: vi.fn(),
    delete: vi.fn(),
  };

  const mockTestCaseRepo = {
    find: vi.fn(),
    delete: vi.fn(),
    createQueryBuilder: vi.fn(),
  };

  const mockTestCaseMetadataRepo = {
    delete: vi.fn(),
  };

  const mockCache = {
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
  };

  const mockTrasher = { trash: vi.fn() };

  const mockAuditLog = {
    log: vi.fn(),
  };

  const mockSuiteRepo = {
    findOne: vi.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListFoldersUseCase, CountFolderTestCasesUseCase, ResolveFolderUseCase, GetFolderUseCase, CreateFolderUseCase, UpdateFolderUseCase, DeleteFolderUseCase,
        {
          provide: getRepositoryToken(Folder),
          useValue: mockRepo,
        },
        {
          provide: getRepositoryToken(TestSuite),
          useValue: mockSuiteRepo,
        },
        {
          provide: getRepositoryToken(TestCase),
          useValue: mockTestCaseRepo,
        },
        {
          provide: getRepositoryToken(TestCaseMetadata),
          useValue: mockTestCaseMetadataRepo,
        },
        { provide: TestCaseTrasher, useValue: mockTrasher },
        {
          provide: CACHE_MANAGER,
          useValue: mockCache,
        },
        {
          provide: IdentityAuditFacade,
          useValue: mockAuditLog,
        },
      ],
    }).compile();

    service = {
      findTree: (projectId: any, testSuiteId: any) => module.get(ListFoldersUseCase).execute({ projectId, testSuiteId }),
      getTestCaseCountsByFolder: (projectId: any) => module.get(CountFolderTestCasesUseCase).execute({ projectId }),
      findOne: (id: any) => module.get(ResolveFolderUseCase).execute({ id }),
      findOneWithRelations: (projectId: any, id: any) => module.get(GetFolderUseCase).execute({ projectId, id }),
      create: (projectId: any, dto: any, actor: any) => module.get(CreateFolderUseCase).execute({ projectId, dto, actor }),
      update: (projectId: any, id: any, dto: any, actor: any) => module.get(UpdateFolderUseCase).execute({ projectId, id, dto, actor }),
      remove: (projectId: any, id: any, actor: any, confirm?: string) => module.get(DeleteFolderUseCase).execute({ projectId, id, actor, confirm }),
    };
    repo = module.get<Repository<Folder>>(getRepositoryToken(Folder));
    cache = module.get(CACHE_MANAGER);
    auditLog = module.get<IdentityAuditFacade>(IdentityAuditFacade);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('findTree', () => {
    it('should return cached tree if available', async () => {
      const cachedTree = [{ id: 1, name: 'Cached', children: [] }];
      mockCache.get.mockResolvedValue(cachedTree);

      const result = await service.findTree(1);

      expect(result).toEqual(cachedTree);
      expect(mockCache.get).toHaveBeenCalledWith('tree:1');
      expect(mockRepo.find).not.toHaveBeenCalled();
    });

    it('should build and cache tree if not in cache', async () => {
      const folders = [
        { id: 1, name: 'Root', parentId: null, position: 0, projectId: 1 },
        { id: 2, name: 'Child', parentId: 1, position: 0, projectId: 1 },
      ] as Folder[];
      mockCache.get.mockResolvedValue(null);
      mockRepo.find.mockResolvedValue(folders);

      const result = await service.findTree(1);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe(1);
      expect(result[0].children).toHaveLength(1);
      expect(result[0].children[0].id).toBe(2);
      expect(mockCache.set).toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('should return a folder if found', async () => {
      mockRepo.findOne.mockResolvedValue(mockFolder);
      const result = await service.findOne(1);
      expect(result).toEqual(mockFolder);
    });

    it('should throw NotFoundException if not found', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne(1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('should create and save a new folder', async () => {
      const dto = { name: 'New Folder', position: 1 };
      mockRepo.create.mockReturnValue({ ...dto, projectId: 1 });
      mockRepo.save.mockResolvedValue({ id: 2, ...dto, projectId: 1 });

      const result = await service.create(1, dto);

      expect(result.id).toBe(2);
      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Folder', projectId: 1 }));
      expect(mockCache.del).toHaveBeenCalledWith('tree:1');
      expect(mockAuditLog.log).toHaveBeenCalledWith('Folder', 2, 1, 'created', expect.any(Object), expect.any(Object));
    });

    it('trims surrounding whitespace from the name', async () => {
      mockRepo.create.mockReturnValue({ name: 'New Folder', projectId: 1 });
      mockRepo.save.mockResolvedValue({ id: 2, name: 'New Folder', projectId: 1 });

      await service.create(1, { name: '  New Folder  ' });

      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'New Folder' }));
    });

    it('rejects a name that is only whitespace before touching the repo', async () => {
      await expect(service.create(1, { name: '   ' })).rejects.toThrow(BadRequestException);
      expect(mockRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should update and save the folder', async () => {
      const dto = { name: 'Updated Name' };
      mockRepo.findOne.mockResolvedValue({ ...mockFolder });
      mockRepo.save.mockResolvedValue({ ...mockFolder, ...dto });

      const result = await service.update(1, 1, dto);

      expect(result.name).toBe('Updated Name');
      expect(mockRepo.save).toHaveBeenCalled();
      expect(mockCache.del).toHaveBeenCalledWith('tree:1');
      expect(mockAuditLog.log).toHaveBeenCalledWith('Folder', 1, 1, 'updated', expect.any(Object), expect.any(Object));
    });

    it('should throw NotFoundException if folder to update is not found', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.update(1, 1, { name: 'Fail' })).rejects.toThrow(NotFoundException);
    });

    it('trims surrounding whitespace from a renamed folder', async () => {
      mockRepo.findOne.mockResolvedValue({ ...mockFolder });
      mockRepo.save.mockImplementation(async (f: any) => f);

      await service.update(1, 1, { name: '  Updated Name  ' });

      expect(mockRepo.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Updated Name' }));
    });

    it('treats a whitespace-only rename as no change and logs nothing', async () => {
      mockRepo.findOne.mockResolvedValue({ ...mockFolder });
      mockRepo.save.mockImplementation(async (f: any) => f);

      await service.update(1, 1, { name: `  ${mockFolder.name}  ` });

      expect(mockAuditLog.log).not.toHaveBeenCalled();
    });

    it('rejects a whitespace-only rename', async () => {
      mockRepo.findOne.mockResolvedValue({ ...mockFolder });

      await expect(service.update(1, 1, { name: '   ' })).rejects.toThrow(BadRequestException);
      expect(mockRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should remove the folder and clear cache', async () => {
      mockRepo.findOne.mockResolvedValue({ ...mockFolder, testSuiteId: 10 });
      mockRepo.find.mockResolvedValue([{ ...mockFolder, testSuiteId: 10 }]);
      mockTestCaseRepo.find.mockResolvedValue([]);

      await service.remove(1, 1);

      expect(mockRepo.delete).toHaveBeenCalledWith({ id: expect.any(Object), projectId: 1 });
      expect(mockCache.del).toHaveBeenCalledWith('tree:1');
      expect(mockCache.del).toHaveBeenCalledWith('tree:1:10');
      expect(mockAuditLog.log).toHaveBeenCalledWith('Folder', 1, 1, 'deleted', expect.any(Object), expect.any(Object));
    });

    it('should trash the subtree test cases before deleting the folders', async () => {
      mockRepo.findOne.mockResolvedValue({ ...mockFolder, testSuiteId: 10 });
      mockRepo.find.mockResolvedValue([
        { id: 1, name: 'Root', projectId: 1, testSuiteId: 10, parentId: null, position: 0 },
        { id: 2, name: 'Child', projectId: 1, testSuiteId: 10, parentId: 1, position: 0 },
        { id: 3, name: 'Leaf', projectId: 1, testSuiteId: 10, parentId: 2, position: 0 },
      ] as Folder[]);
      mockTestCaseRepo.find.mockResolvedValue([
        { id: 11, folderId: 1 },
        { id: 12, folderId: 3 },
      ]);

      await service.remove(1, 1);

      expect(mockTrasher.trash).toHaveBeenCalledWith(1, [11, 12], { id: null, sub: null }, undefined);
      expect(mockTestCaseRepo.delete).not.toHaveBeenCalled();
      expect(mockRepo.delete).toHaveBeenCalledWith({ id: expect.any(Object), projectId: 1 });
    });

    it('should throw NotFoundException if folder to remove is not found', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.remove(1, 1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getTestCaseCountsByFolder', () => {
    const makeQueryBuilder = (rows: { folderId: number; count: string }[]) => ({
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      groupBy: vi.fn().mockReturnThis(),
      getRawMany: vi.fn().mockResolvedValue(rows),
    });

    it('returns a map of folderId to test case count', async () => {
      const qb = makeQueryBuilder([
        { folderId: 1, count: '3' },
        { folderId: 2, count: '12' },
      ]);
      mockTestCaseRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getTestCaseCountsByFolder(1);

      expect(result).toEqual({ 1: 3, 2: 12 });
      expect(qb.where).toHaveBeenCalledWith('tc.projectId = :projectId', { projectId: 1 });
      expect(qb.andWhere).toHaveBeenCalledWith('tc.folderId IS NOT NULL');
      expect(qb.groupBy).toHaveBeenCalledWith('tc.folderId');
    });

    it('returns an empty object when the project has no test cases', async () => {
      const qb = makeQueryBuilder([]);
      mockTestCaseRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getTestCaseCountsByFolder(1);

      expect(result).toEqual({});
    });
  });
});
