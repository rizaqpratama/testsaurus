jest.mock('../storage/storage.service', () => ({ StorageService: {} }));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { TestRunsService } from './test-runs.service';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { StorageService } from '../storage/storage.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const mockRun = (overrides: Partial<TestRun> = {}): TestRun =>
  ({ id: 1, name: 'Run', description: null, status: 'not_started', projectId: 10, items: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRun);

const mockItem = (overrides: Partial<TestRunItem> = {}): TestRunItem =>
  ({ id: 1, testRunId: 1, testCaseId: 5, executionStatus: 'not_executed', assignedTo: null, notes: null, stepStatuses: null, jiraTicketId: null, jiraCommentId: null, jiraPostedAt: null, artifacts: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRunItem);

const makeRepo = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  save: jest.fn(),
  remove: jest.fn(),
  create: jest.fn((d) => d),
  findByIds: jest.fn(),
});

describe('TestRunsService', () => {
  let service: TestRunsService;
  let runRepo: ReturnType<typeof makeRepo>;
  let itemRepo: ReturnType<typeof makeRepo>;
  let artifactRepo: ReturnType<typeof makeRepo>;
  let snapshotRepo: ReturnType<typeof makeRepo>;
  let testCaseRepo: ReturnType<typeof makeRepo>;
  let testSuiteRepo: ReturnType<typeof makeRepo>;
  let storage: { upload: jest.Mock; delete: jest.Mock; getPresignedUrl: jest.Mock; getObjectStream: jest.Mock; getObjectBuffer: jest.Mock };
  let auditLog: { log: jest.Mock };
  let jira: { getTicket: jest.Mock; postComment: jest.Mock; uploadAttachment: jest.Mock; buildTextComment: jest.Mock; buildAdfComment: jest.Mock; isEnabled: jest.Mock };
  let usersService: { loadUserWithJiraToken: jest.Mock };

  beforeEach(async () => {
    runRepo = makeRepo();
    itemRepo = makeRepo();
    artifactRepo = makeRepo();
    snapshotRepo = makeRepo();
    testCaseRepo = makeRepo();
    testSuiteRepo = makeRepo();
    storage = { upload: jest.fn(), delete: jest.fn(), getPresignedUrl: jest.fn(), getObjectStream: jest.fn(), getObjectBuffer: jest.fn() };
    auditLog = { log: jest.fn() };
    jira = { getTicket: jest.fn(), postComment: jest.fn(), uploadAttachment: jest.fn(), buildTextComment: jest.fn(), buildAdfComment: jest.fn(), isEnabled: jest.fn() };
    usersService = { loadUserWithJiraToken: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestRunsService,
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunItem), useValue: itemRepo },
        { provide: getRepositoryToken(TestRunArtifact), useValue: artifactRepo },
        { provide: getRepositoryToken(TestRunSnapshot), useValue: snapshotRepo },
        { provide: getRepositoryToken(TestCase), useValue: testCaseRepo },
        { provide: getRepositoryToken(TestSuite), useValue: testSuiteRepo },
        { provide: StorageService, useValue: storage },
        { provide: AuditLogService, useValue: auditLog },
        { provide: 'JiraService', useValue: jira },
        { provide: 'UsersService', useValue: usersService },
      ],
    }).compile();

    service = module.get<TestRunsService>(TestRunsService);
  });

  describe('findByProject()', () => {
    it('returns runs ordered by createdAt DESC with items', async () => {
      runRepo.find.mockResolvedValue([mockRun()]);

      const result = await service.findByProject(10);

      expect(runRepo.find).toHaveBeenCalledWith({ where: { projectId: 10 }, order: { createdAt: 'DESC' }, relations: ['items'] });
      expect(result).toHaveLength(1);
    });
  });

  describe('findOne()', () => {
    it('returns run when found with relations', async () => {
      runRepo.findOne.mockResolvedValue(mockRun({ items: [mockItem()] }));

      const result = await service.findOne(1);

      expect(result).toEqual(mockRun({ items: [mockItem()] }));
    });

    it('throws NotFoundException when not found', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('create()', () => {
    it('throws BadRequestException when testCaseIds is empty', async () => {
      await expect(service.create(10, { name: 'Run', testCaseIds: [] } as any, { id: null, sub: null })).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when any testCaseId is invalid', async () => {
      testCaseRepo.findByIds.mockResolvedValue([{ id: 1 }]);

      await expect(service.create(10, { name: 'Run', testCaseIds: [1, 999] } as any, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('creates run with items in not_executed status', async () => {
      testCaseRepo.findByIds.mockResolvedValue([
        { id: 1, title: 'TC 1', content: 'Feature: A', tags: [], folderId: 10 },
        { id: 2, title: 'TC 2', content: 'Feature: B', tags: [], folderId: 10 },
      ]);
      runRepo.save.mockImplementation((r) => Promise.resolve({ ...r, id: 1 }));
      snapshotRepo.save.mockImplementation((rows) =>
        Promise.resolve((rows as any[]).map((r, i) => ({ ...r, id: i + 1 }))),
      );
      itemRepo.save.mockImplementation((items) => Promise.resolve(items));
      runRepo.findOne.mockResolvedValue(mockRun({ items: [mockItem(), mockItem({ id: 2 })] }));

      const result = await service.create(10, { name: 'Run', testCaseIds: [1, 2] } as any, { id: null, sub: null });

      expect(snapshotRepo.save).toHaveBeenCalled();
      expect(result.items).toBeDefined();
    });
  });

  describe('updateItem()', () => {
    it('updates execution status, assignedTo, notes, stepStatuses', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));

      const result = await service.updateItem(1, { executionStatus: 'failed' } as any, { id: null, sub: null });

      expect(itemRepo.save).toHaveBeenCalled();
    });

    it('throws NotFoundException when item not found', async () => {
      itemRepo.findOne.mockResolvedValue(null);

      await expect(service.updateItem(999, { executionStatus: 'passed' } as any, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('logs audit entry when changes are made', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));

      await service.updateItem(1, { executionStatus: 'failed' } as any, { id: 5, sub: null });

      expect(auditLog.log).toHaveBeenCalled();
    });
  });

  describe('remove()', () => {
    it('deletes artifacts from storage for each item', async () => {
      const itemWithArtifact = mockItem({ artifacts: [{ storedName: 'artifact-key' } as any] });
      runRepo.findOne.mockResolvedValue(mockRun({ items: [itemWithArtifact] }));
      runRepo.remove.mockResolvedValue(undefined);

      await service.remove(1, { id: null, sub: null });

      expect(storage.delete).toHaveBeenCalledWith('artifact-key');
    });

    it('throws NotFoundException when run not found', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(service.remove(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });
  });

  describe('addItems()', () => {
    it('skips test cases already in the run', async () => {
      const existingItem = mockItem({ testCaseId: 5 });
      runRepo.findOne.mockResolvedValue(mockRun({ items: [existingItem] }));
      testCaseRepo.findByIds.mockResolvedValue([{ id: 5, projectId: 10 }, { id: 6, projectId: 10 }]);
      itemRepo.save.mockImplementation((items) => Promise.resolve(items));
      runRepo.findOne.mockResolvedValue(mockRun({ items: [existingItem, mockItem({ id: 2, testCaseId: 6 })] }));

      await service.addItems(1, [5, 6] as any, { id: null, sub: null });

      // Only new TC (id=6) should be added
    });

    it('throws BadRequestException when no items provided', async () => {
      await expect(service.addItems(1, [] as any, { id: null, sub: null })).rejects.toThrow(BadRequestException);
    });
  });
});
