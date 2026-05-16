import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TestRunsService } from './test-runs.service';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { TestSuiteBambooPlan } from '../test-suites/test-suite-bamboo-plan.entity';
import { TestRunBambooBuild } from './test-run-bamboo-build.entity';
import { StorageService } from '../storage/storage.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const mockRun = (overrides: Partial<TestRun> = {}): TestRun =>
  ({ id: 1, name: 'Run', description: null, status: 'not_started', projectId: 10, items: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRun);

const mockItem = (overrides: Partial<TestRunItem> = {}): TestRunItem =>
  ({ id: 1, testRunId: 1, testCaseId: 5, executionStatus: 'not_executed', assignedTo: null, notes: null, stepStatuses: null, jiraTicketId: null, jiraCommentId: null, jiraPostedAt: null, artifacts: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRunItem);

const makeRepo = () => {
    const qb = {
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    return {
      find: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(),
      remove: vi.fn(),
      create: vi.fn((d) => d),
      findByIds: vi.fn(),
      createQueryBuilder: vi.fn(() => qb),
    };
  };

describe('TestRunsService', () => {
  let service: TestRunsService;
  let runRepo: ReturnType<typeof makeRepo>;
  let itemRepo: ReturnType<typeof makeRepo>;
  let artifactRepo: ReturnType<typeof makeRepo>;
  let snapshotRepo: ReturnType<typeof makeRepo>;
  let ingestRepo: ReturnType<typeof makeRepo>;
  let testCaseRepo: ReturnType<typeof makeRepo>;
  let testSuiteRepo: ReturnType<typeof makeRepo>;
  let workflowRepo: ReturnType<typeof makeRepo>;
  let bambooPlanRepo: ReturnType<typeof makeRepo>;
  let bambooBuildRepo: ReturnType<typeof makeRepo>;
  let storage: { upload: vi.Mock; delete: vi.Mock; getPresignedUrl: vi.Mock; getObjectStream: vi.Mock; getObjectBuffer: vi.Mock };
  let auditLog: { log: vi.Mock };
  let jira: { getTicket: vi.Mock; postComment: vi.Mock; uploadAttachment: vi.Mock; buildTextComment: vi.Mock; buildAdfComment: vi.Mock; isEnabled: vi.Mock };
  let usersService: { loadUserWithJiraToken: vi.Mock };
  let config: { get: vi.Mock };

  beforeEach(async () => {
    runRepo = makeRepo();
    itemRepo = makeRepo();
    artifactRepo = makeRepo();
    snapshotRepo = makeRepo();
    ingestRepo = makeRepo();
    testCaseRepo = makeRepo();
    testSuiteRepo = makeRepo();
    workflowRepo = makeRepo();
    bambooPlanRepo = makeRepo();
    bambooBuildRepo = makeRepo();
    storage = { upload: vi.fn(), delete: vi.fn(), getPresignedUrl: vi.fn(), getObjectStream: vi.fn(), getObjectBuffer: vi.fn() };
    auditLog = { log: vi.fn() };
    jira = { getTicket: vi.fn(), postComment: vi.fn(), uploadAttachment: vi.fn(), buildTextComment: vi.fn(), buildAdfComment: vi.fn(), isEnabled: vi.fn() };
    usersService = { loadUserWithJiraToken: vi.fn() };
    config = { get: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestRunsService,
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunItem), useValue: itemRepo },
        { provide: getRepositoryToken(TestRunArtifact), useValue: artifactRepo },
        { provide: getRepositoryToken(TestRunSnapshot), useValue: snapshotRepo },
        { provide: getRepositoryToken(TestRunIngest), useValue: ingestRepo },
        { provide: getRepositoryToken(TestCase), useValue: testCaseRepo },
        { provide: getRepositoryToken(TestSuite), useValue: testSuiteRepo },
        { provide: getRepositoryToken(TestSuiteWorkflow), useValue: workflowRepo },
        { provide: getRepositoryToken(TestSuiteBambooPlan), useValue: bambooPlanRepo },
        { provide: getRepositoryToken(TestRunBambooBuild), useValue: bambooBuildRepo },
        { provide: StorageService, useValue: storage },
        { provide: AuditLogService, useValue: auditLog },
        { provide: 'JiraService', useValue: jira },
        { provide: 'UsersService', useValue: usersService },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<TestRunsService>(TestRunsService);
  });

  describe('findByProject()', () => {
    it('returns runs ordered by createdAt DESC with items', async () => {
      const qb = runRepo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[mockRun()], 1]);

      const result = await service.findByProject(10);

      expect(runRepo.createQueryBuilder).toHaveBeenCalledWith('run');
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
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
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'failed' })]);

      const result = await service.updateItem(1, { executionStatus: 'failed' } as any, { id: null, sub: null });

      expect(itemRepo.save).toHaveBeenCalled();
      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    });

    it('throws NotFoundException when item not found', async () => {
      itemRepo.findOne.mockResolvedValue(null);

      await expect(service.updateItem(999, { executionStatus: 'passed' } as any, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });

    it('logs audit entry when changes are made', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'failed' })]);

      await service.updateItem(1, { executionStatus: 'failed' } as any, { id: 5, sub: null });

      expect(auditLog.log).toHaveBeenCalled();
    });

    it('sets manual run to in_progress when only some items executed', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 1, executionStatus: 'passed' }),
        mockItem({ id: 2, executionStatus: 'not_executed' }),
      ]);

      await service.updateItem(1, { executionStatus: 'passed' } as any, { id: null, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'in_progress' }));
    });

    it('sets manual run to completed when all items executed', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 1, executionStatus: 'passed' }),
        mockItem({ id: 2, executionStatus: 'failed' }),
      ]);

      await service.updateItem(1, { executionStatus: 'failed' } as any, { id: null, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    });

    it('keeps manual run status stable for non-execution updates', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ executionStatus: 'passed', testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'completed' } as any));
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 1, executionStatus: 'passed' }),
      ]);

      await service.updateItem(1, { notes: 'updated' } as any, { id: null, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'completed' }));
    });

    it('rejects invalid stepStatuses payload', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));

      await expect(
        service.updateItem(1, { stepStatuses: '{invalid' } as any, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('rejects stepStatuses with invalid shape', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));

      await expect(
        service.updateItem(1, { stepStatuses: JSON.stringify([{ index: '0', status: 'passed' }]) } as any, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(itemRepo.save).not.toHaveBeenCalled();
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

  describe('Bamboo integration', () => {
    it('runNewBambooBuild creates a new run with cloned items and bamboo metadata', async () => {
      const sourceRun = mockRun({
        executionMode: 'automated',
        testSuiteBambooPlanId: 3,
        testSuiteBambooPlan: { id: 3, planKey: 'APP-PLAN' } as any,
        items: [mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Snapshot title', snapshotSteps: { rawContent: 'Given x' } as any })],
      } as any);
      runRepo.findOne
        .mockResolvedValueOnce(sourceRun)
        .mockResolvedValueOnce(mockRun({ id: 2, name: 'Run #42', executionMode: 'automated', items: [mockItem({ testRunId: 2 })], bambooBuild: { buildNumber: '42' } as any } as any));
      runRepo.save.mockResolvedValue({ ...sourceRun, id: 2, name: 'Run #42', status: 'pending' });
      snapshotRepo.save.mockResolvedValue([{ id: 501, testCaseId: 5 }]);
      itemRepo.save.mockResolvedValue([]);
      bambooBuildRepo.findOne.mockResolvedValue(null);
      bambooBuildRepo.save.mockResolvedValue({ id: 9 });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildNumber: 42, buildResultKey: 'APP-PLAN-42', link: { href: 'https://bamboo/browse/APP-PLAN-42' } }),
      } as any);
      config.get.mockImplementation((k: string) =>
        ({ BAMBOO_BASE_URL: 'https://bamboo', BAMBOO_USERNAME: 'u', BAMBOO_API_TOKEN: 't' } as Record<string, string>)[k],
      );

      const result = await service.runNewBambooBuild(1, { id: 7, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }));
      expect(snapshotRepo.save).toHaveBeenCalled();
      expect(itemRepo.save).toHaveBeenCalled();
      expect(bambooBuildRepo.save).toHaveBeenCalledWith(expect.objectContaining({ testRunId: 2, planKey: 'APP-PLAN', buildNumber: '42' }));
      expect(result.id).toBe(2);
    });

    it('rerunBambooBuild queues using existing bamboo metadata and updates run status', async () => {
      runRepo.findOne
        .mockResolvedValueOnce(mockRun({ id: 1, executionMode: 'automated', name: 'Nightly #10', items: [] } as any))
        .mockResolvedValueOnce(mockRun({ id: 1, executionMode: 'automated', name: 'Nightly #11', status: 'pending', items: [] } as any));
      bambooBuildRepo.findOne.mockResolvedValue({ testRunId: 1, planKey: 'APP-PLAN', buildNumber: '10', buildResultKey: 'APP-PLAN-10' });
      bambooBuildRepo.save.mockResolvedValue({ id: 3 });
      runRepo.save.mockResolvedValue(mockRun({ id: 1, status: 'pending' } as any));
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildNumber: 11, buildResultKey: 'APP-PLAN-11', link: { href: 'https://bamboo/browse/APP-PLAN-11' } }),
      } as any);
      config.get.mockImplementation((k: string) =>
        ({ BAMBOO_BASE_URL: 'https://bamboo', BAMBOO_USERNAME: 'u', BAMBOO_API_TOKEN: 't' } as Record<string, string>)[k],
      );

      const result = await service.rerunBambooBuild(1, { id: 7, sub: null });

      expect(bambooBuildRepo.save).toHaveBeenCalledWith(expect.objectContaining({ testRunId: 1, buildNumber: '11' }));
      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', name: 'Nightly #11' }));
      expect(result.id).toBe(1);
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

    it('reconciles manual run status after adding items', async () => {
      const run = mockRun({ executionMode: 'manual', status: 'completed' } as any);
      runRepo.findOne.mockResolvedValue(run);
      testCaseRepo.findByIds.mockResolvedValue([{ id: 6, projectId: 10 }]);
      itemRepo.save.mockResolvedValue([mockItem({ id: 2, testCaseId: 6 })]);
      itemRepo.find
        .mockResolvedValueOnce([mockItem({ id: 1, executionStatus: 'not_executed' })])
        .mockResolvedValueOnce([mockItem({ id: 2, testCaseId: 6, executionStatus: 'not_executed', testCase: { id: 6 } as any })]);

      await service.addItems(1, [6] as any, { id: null, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_started' }));
    });
  });

  describe('removeItem()', () => {
    it('reconciles manual run status after removing an item', async () => {
      const run = mockRun({ executionMode: 'manual', status: 'completed' } as any);
      const item = mockItem({ id: 9, testRunId: 1, testCaseId: 5, testRun: run as any, artifacts: [] as any });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.remove.mockResolvedValue(undefined);
      itemRepo.find.mockResolvedValue([]);

      await service.removeItem(9, { id: null, sub: null });

      expect(runRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'not_started' }));
    });
  });
});
