import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { FoldersService, FolderNode } from './folders.service';
import { Folder } from './folder.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

const fixedDate = new Date('2026-04-30T06:23:55.561Z');
const mockFolder = (overrides: Partial<Folder> = {}): Folder =>
  ({ id: 1, name: 'Folder', description: null, background: null, projectId: 10, testSuiteId: 5, parentId: null, position: 0, createdAt: fixedDate, updatedAt: fixedDate, ...overrides } as Folder);

const mockAuditLog = () => ({
  log: jest.fn(),
});

describe('FoldersService', () => {
  let service: FoldersService;
  let repo: any;
  let suiteRepo: any;
  let cache: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let auditLog: ReturnType<typeof mockAuditLog>;

  beforeEach(async () => {
    repo = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
      create: jest.fn((d) => ({ ...d, id: 1, createdAt: new Date(), updatedAt: new Date() })),
    };
    suiteRepo = {
      findOne: jest.fn(),
    };
    cache = { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), del: jest.fn().mockResolvedValue(undefined) };
    auditLog = mockAuditLog();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FoldersService,
        { provide: getRepositoryToken(Folder), useValue: repo },
        { provide: getRepositoryToken(TestSuite), useValue: suiteRepo },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: AuditLogService, useValue: auditLog },
      ],
    }).compile();

    service = module.get<FoldersService>(FoldersService);
  });

  describe('findTree()', () => {
    it('returns cached tree when available', async () => {
      const cachedTree: FolderNode[] = [{ id: 1, name: 'Cached', projectId: 10, testSuiteId: 5, parentId: null, position: 0, children: [], createdAt: new Date(), updatedAt: new Date() }];
      cache.get.mockResolvedValueOnce(cachedTree);

      const result = await service.findTree(10);

      expect(result).toEqual(cachedTree);
      expect(repo.find).not.toHaveBeenCalled();
    });

    it('builds tree from flat folder list', async () => {
      cache.get.mockResolvedValue(null);
      repo.find.mockResolvedValue([
        mockFolder({ id: 1, name: 'Root', parentId: null }),
        mockFolder({ id: 2, name: 'Child', parentId: 1 }),
      ]);

      const result = await service.findTree(10);

      expect(result).toHaveLength(1);
      expect(result[0].children).toHaveLength(1);
      expect(result[0].children[0].name).toBe('Child');
    });

    it('adds orphaned children (unknown parent) to root', async () => {
      cache.get.mockResolvedValue(null);
      repo.find.mockResolvedValue([
        mockFolder({ id: 1, name: 'Root' }),
        mockFolder({ id: 2, name: 'Orphan', parentId: 999 }),
      ]);

      const result = await service.findTree(10);

      expect(result).toHaveLength(2); // Root + Orphan both at root
    });

    it('caches tree result for 10 minutes', async () => {
      cache.get.mockResolvedValue(null);
      repo.find.mockResolvedValue([mockFolder({ id: 1, name: 'Root' })]);

      await service.findTree(10);

      expect(cache.set).toHaveBeenCalledWith('tree:10', expect.any(Array), 600_000);
    });
  });

  describe('findOne()', () => {
    it('returns folder when found', async () => {
      repo.findOne.mockResolvedValue(mockFolder());

      const result = await service.findOne(1);

      expect(result).toEqual(mockFolder());
    });

    it('throws NotFoundException when not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create()', () => {
    it('defaults position to 0 when not provided', async () => {
      repo.save.mockImplementation((f) => Promise.resolve(f));

      const result = await service.create(10, { name: 'New Folder' } as any);

      expect((repo.save.mock.calls[0][0] as any).position).toBe(0);
    });

    it('invalidates tree cache after creation', async () => {
      repo.save.mockImplementation((f) => Promise.resolve(f));

      await service.create(10, { name: 'New' } as any);

      expect(cache.del).toHaveBeenCalledWith('tree:10');
    });

    it('logs audit entry on creation', async () => {
      repo.save.mockImplementation((f) => Promise.resolve(f));

      await service.create(10, { name: 'New' } as any);

      expect(auditLog.log).toHaveBeenCalled();
    });
  });

  describe('update()', () => {
    it('logs audit only when changes exist', async () => {
      repo.findOne.mockResolvedValue(mockFolder({ name: 'Old' }));
      repo.save.mockImplementation((f) => Promise.resolve(f));

      await service.update(10, 1, { name: 'Old' } as any);

      // No changes → no audit log
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('logs audit when changes are made', async () => {
      repo.findOne.mockResolvedValue(mockFolder({ name: 'Old' }));
      repo.save.mockImplementation((f) => Promise.resolve(f));

      await service.update(10, 1, { name: 'New' } as any);

      expect(auditLog.log).toHaveBeenCalled();
    });

    it('invalidates tree cache after update', async () => {
      repo.findOne.mockResolvedValue(mockFolder());
      repo.save.mockImplementation((f) => Promise.resolve(f));

      await service.update(10, 1, { name: 'New' } as any);

      expect(cache.del).toHaveBeenCalledWith('tree:10');
    });

    it('throws NotFoundException when folder not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.update(10, 999, { name: 'X' } as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove()', () => {
    it('invalidates tree cache after removal', async () => {
      repo.findOne.mockResolvedValue(mockFolder({ id: 1, projectId: 10 }));
      repo.remove.mockResolvedValue(undefined);

      await service.remove(10, 1);

      expect(cache.del).toHaveBeenCalledWith('tree:10');
    });

    it('throws NotFoundException when folder not found', async () => {
      repo.findOne.mockResolvedValue(null);

      await expect(service.remove(10, 999)).rejects.toThrow(NotFoundException);
    });
  });
});
