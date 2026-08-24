import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import JSZip from 'jszip';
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
import { TestRunExecution } from './test-run-execution.entity';
import { DataSource } from 'typeorm';
import { StorageService } from '../storage/storage.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { UsersService } from '../users/users.service';
import { GithubService } from '../github/github.service';
import { Project } from '../projects/project.entity';

const FIXED_DATE = new Date('2026-01-01T00:00:00.000Z');

const mockExecution = (overrides: Partial<TestRunExecution> = {}): TestRunExecution =>
  ({
    id: 100,
    testRunId: 1,
    executionIndex: 1,
    status: 'not_started',
    trigger: 'manual',
    branch: null,
    commit: null,
    githubRunId: null,
    githubWorkflowUrl: null,
    githubCheckRunId: null,
    githubActorUserId: null,
    createdByUserId: null,
    callbackReceivedAt: null,
    startedAt: null,
    finishedAt: null,
    bambooBuild: null,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    ...overrides,
  } as TestRunExecution);

const mockRun = (overrides: Partial<TestRun> = {}): TestRun =>
  ({ id: 1, name: 'Run', description: null, status: 'not_started', projectId: 10, currentExecutionId: 100, currentExecution: mockExecution(), items: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRun);

/**
 * A run whose current execution has already been dispatched once, so a further
 * GitHub trigger opens a new build. The default `mockRun` carries a pristine
 * execution, which the dispatch reuses instead.
 */
const triggeredRun = (overrides: Partial<TestRun> = {}): TestRun =>
  mockRun({
    currentExecution: mockExecution({ status: 'completed', startedAt: FIXED_DATE, githubRunId: '900' }),
    ...overrides,
  });

const mockItem = (overrides: Partial<TestRunItem> = {}): TestRunItem =>
  ({ id: 1, testRunId: 1, testRunExecutionId: 100, testCaseId: 5, executionStatus: 'not_executed', assignedTo: null, notes: null, stepStatuses: null, outlineExecutionStatuses: null, jiraTicketId: null, jiraCommentId: null, jiraPostedAt: null, artifacts: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRunItem);

const makeRepo = () => {
    const qb = {
      select: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
      getMany: vi.fn().mockResolvedValue([]),
      getRawOne: vi.fn().mockResolvedValue({ max: '1' }),
    };
    return {
      find: vi.fn(),
      findOne: vi.fn(),
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
      save: vi.fn(),
      remove: vi.fn(),
      update: vi.fn(),
      create: vi.fn((d) => d),
      findByIds: vi.fn(),
      createQueryBuilder: vi.fn(() => qb),
    };
  };

const makeEntityManager = () => ({
  findOne: vi.fn(),
  find: vi.fn().mockResolvedValue([]),
  save: vi.fn(async (value: any) =>
    Array.isArray(value) ? value.map((entry, idx) => ({ id: idx + 1, ...entry })) : { id: 200, ...value },
  ),
  create: vi.fn((_entity: any, data: any) => data),
  update: vi.fn(),
  createQueryBuilder: vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getRawOne: vi.fn().mockResolvedValue({ max: '1' }),
  })),
});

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
  let executionRepo: ReturnType<typeof makeRepo>;
  let em: ReturnType<typeof makeEntityManager>;
  let dataSource: { transaction: vi.Mock };
  let storage: { upload: vi.Mock; delete: vi.Mock; getPresignedUrl: vi.Mock; getObjectStream: vi.Mock; getObjectBuffer: vi.Mock };
  let auditLog: { log: vi.Mock };
  let jira: { getTicket: vi.Mock; postComment: vi.Mock; uploadAttachment: vi.Mock; buildTextComment: vi.Mock; buildAdfComment: vi.Mock; isEnabled: vi.Mock };
  let usersService: { resolveJiraCredentials: vi.Mock; resolveBambooCredentials: vi.Mock; resolveGithubToken: vi.Mock };
  let githubService: { headers: vi.Mock };
  let projectRepo: ReturnType<typeof makeRepo>;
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
    executionRepo = makeRepo();
    em = makeEntityManager();
    dataSource = { transaction: vi.fn(async (cb: any) => cb(em)) };
    // Sensible defaults so the execution-scoped read paths work out of the box.
    executionRepo.findOne.mockImplementation(async ({ where }: any = {}) =>
      mockExecution({ id: where?.id ?? 100, testRunId: where?.testRunId ?? 1 }),
    );
    executionRepo.save.mockImplementation(async (execution: any) => ({ id: 100, ...execution }));
    itemRepo.find.mockResolvedValue([]);
    storage = { upload: vi.fn(), delete: vi.fn(), getPresignedUrl: vi.fn(), getObjectStream: vi.fn(), getObjectBuffer: vi.fn() };
    auditLog = { log: vi.fn() };
    jira = { getTicket: vi.fn(), postComment: vi.fn(), uploadAttachment: vi.fn(), buildTextComment: vi.fn(), buildAdfComment: vi.fn(), isEnabled: vi.fn() };
    usersService = { resolveJiraCredentials: vi.fn(), resolveBambooCredentials: vi.fn(), resolveGithubToken: vi.fn() };
    githubService = { headers: vi.fn().mockReturnValue({
      Authorization: 'Bearer test-token',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    }) };
    projectRepo = makeRepo();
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
        { provide: getRepositoryToken(TestRunExecution), useValue: executionRepo },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: StorageService, useValue: storage },
        { provide: AuditLogService, useValue: auditLog },
        { provide: 'JiraService', useValue: jira },
        { provide: UsersService, useValue: usersService },
        { provide: GithubService, useValue: githubService },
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
    it('returns the run with the current execution and its items', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      itemRepo.find.mockResolvedValue([mockItem()]);

      const result = await service.findOne(1);

      expect(result.items).toEqual([mockItem()]);
      expect(result.currentExecution?.id).toBe(100);
      expect(result.bambooBuild).toBeNull();
      expect(itemRepo.find).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunExecutionId: 100 },
      }));
    });

    it('loads a specific execution when executionId is passed', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findOne.mockResolvedValue(mockExecution({ id: 90, executionIndex: 1, status: 'failed' }));
      itemRepo.find.mockResolvedValue([mockItem({ id: 7, testRunExecutionId: 90 })]);

      const result = await service.findOne(1, 90);

      expect(executionRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 90, testRunId: 1 },
      }));
      expect(result.items).toEqual([mockItem({ id: 7, testRunExecutionId: 90 })]);
      expect(result.currentExecution?.id).toBe(90);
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
      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });

    it('rejects result edits on an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', status: 'in_progress' } as any));

      await expect(
        service.updateItem(1, { executionStatus: 'passed' } as any, { id: null, sub: null }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.updateItem(1, { stepStatuses: [{ index: 0, status: 'passed' }] } as any, { id: null, sub: null }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        service.updateItem(1, { outlineExecutionStatuses: [{ row: 0, status: 'failed' }] } as any, { id: null, sub: null }),
      ).rejects.toThrow(ForbiddenException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('still allows notes and assignee edits on an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([mockItem()]);

      const result = await service.updateItem(
        1,
        { notes: 'flaky on staging', assignedTo: 'qa@example.com' } as any,
        { id: null, sub: null },
      );

      expect(result.notes).toBe('flaky on staging');
      expect(result.assignedTo).toBe('qa@example.com');
    });

    it('rejects result edits on a historical execution of an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testRunExecutionId: 99, testCase: { projectId: 10 } as any }));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', currentExecutionId: 100 } as any));

      await expect(
        service.updateItemInRun(1, 1, { executionStatus: 'passed' } as any, { id: null, sub: null }),
      ).rejects.toThrow(ForbiddenException);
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

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'in_progress' }));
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

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });

    it('keeps manual run status stable for non-execution updates', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ executionStatus: 'passed', testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'completed' } as any));
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 1, executionStatus: 'passed' }),
      ]);

      await service.updateItem(1, { notes: 'updated' } as any, { id: null, sub: null });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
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

    it('writes per-row outlineExecutionStatuses when provided', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [
          { row: 0, status: 'passed' },
          { row: 1, status: 'failed' },
        ],
      } as any, { id: null, sub: null });

      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'passed' },
        { row: 1, status: 'failed' },
      ]);
    });

    it('applies executionStatus to every outline row by default', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
        '| cherry |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        executionStatus: 'passed',
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('passed');
      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'passed' },
        { row: 1, status: 'passed' },
        { row: 2, status: 'passed' },
      ]);
    });

    it('does not touch per-row statuses when applyToAllOutlineRows=false and no row payload is sent', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        outlineExecutionStatuses: [
          { row: 0, status: 'passed' },
          { row: 1, status: 'failed' },
        ],
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        executionStatus: 'skipped',
        applyToAllOutlineRows: false,
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('skipped');
      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'passed' },
        { row: 1, status: 'failed' },
      ]);
    });

    it('updates only the touched row when a step status is changed on an outline', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
        '| cherry |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        executionStatus: 'not_executed',
        outlineExecutionStatuses: [
          { row: 0, status: 'failed' },
          { row: 1, status: 'passed' },
          { row: 2, status: 'skipped' },
        ],
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        executionStatus: 'passed',
        stepStatuses: [{ index: 0, status: 'passed', outlineRow: 1 }],
      } as any, { id: null, sub: null });

      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'failed' },
        { row: 1, status: 'passed' },
        { row: 2, status: 'skipped' },
      ]);
    });

    it('merges a partial outlineExecutionStatuses update, leaving other rows untouched', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        outlineExecutionStatuses: [
          { row: 0, status: 'failed', name: 'Feeding my lovely - 0' },
          { row: 1, status: 'not_executed', name: 'Feeding my lovely - 1' },
        ],
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [{ row: 1, status: 'passed', name: 'Feeding my lovely - 1' }],
      } as any, { id: null, sub: null });

      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'failed', name: 'Feeding my lovely - 0' },
        { row: 1, status: 'passed', name: 'Feeding my lovely - 1' },
      ]);
    });

    it('rejects outlineExecutionStatuses with an invalid status value', async () => {
      const item = mockItem({ testCase: { projectId: 10 } as any });
      itemRepo.findOne.mockResolvedValue(item);

      await expect(
        service.updateItem(1, {
          outlineExecutionStatuses: [{ row: 0, status: 'bogus' as any }],
        } as any, { id: null, sub: null }),
      ).rejects.toThrow(BadRequestException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('auto-computes parent to in_progress when some sub-scenarios have been touched', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
        '| cherry |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [
          { row: 0, status: 'passed' },
          { row: 1, status: 'not_executed' },
          { row: 2, status: 'not_executed' },
        ],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('in_progress');
    });

    it('auto-computes parent to completed when all sub-scenarios are executed and mixed', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
        '| cherry |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [
          { row: 0, status: 'passed' },
          { row: 1, status: 'failed' },
          { row: 2, status: 'passed' },
        ],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('completed');
    });

    it('auto-computes parent to the single shared status when all sub-scenarios agree', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [
          { row: 0, status: 'failed' },
          { row: 1, status: 'failed' },
        ],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('failed');
    });

    it('does not auto-compute when the caller pins an explicit executionStatus', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        executionStatus: 'in_progress',
        outlineExecutionStatuses: [
          { row: 0, status: 'passed' },
          { row: 1, status: 'passed' },
        ],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('in_progress');
      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'passed' },
        { row: 1, status: 'passed' },
      ]);
    });

    it('preserves sub-scenario name when provided on outlineExecutionStatuses', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        outlineExecutionStatuses: [
          { row: 0, status: 'passed', name: 'feed apple' },
          { row: 1, status: 'failed', name: 'feed banana' },
        ],
      } as any, { id: null, sub: null });

      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'passed', name: 'feed apple' },
        { row: 1, status: 'failed', name: 'feed banana' },
      ]);
    });

    it('preserves names when auto-computing (applyToAllOutlineRows + stepStatuses)', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        outlineExecutionStatuses: [
          { row: 0, status: 'passed', name: 'feed apple' },
          { row: 1, status: 'skipped', name: 'feed banana' },
        ],
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        executionStatus: 'failed',
        applyToAllOutlineRows: true,
      } as any, { id: null, sub: null });

      expect(result.outlineExecutionStatuses).toEqual([
        { row: 0, status: 'failed', name: 'feed apple' },
        { row: 1, status: 'failed', name: 'feed banana' },
      ]);
    });

    it('auto-computes parent to in_progress from a per-step update (no outlineExecutionStatuses yet)', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
        '| cherry |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        executionStatus: 'not_executed',
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        stepStatuses: [{ index: 0, status: 'passed', outlineRow: 0 }],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('in_progress');
    });

    it('auto-computes parent to completed when a per-step update makes all sub-scenarios mixed', async () => {
      const outline = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const item = mockItem({
        testCase: { projectId: 10 } as any,
        snapshotSteps: { rawContent: outline },
        executionStatus: 'in_progress',
      });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([item]);

      const result = await service.updateItem(1, {
        stepStatuses: [
          { index: 0, status: 'passed', outlineRow: 0 },
          { index: 0, status: 'failed', outlineRow: 1 },
        ],
      } as any, { id: null, sub: null });

      expect(result.executionStatus).toBe('completed');
    });
  });

  describe('computeExecutionSummary()', () => {
    const outlineContent = [
      'Scenario Outline: feed',
      'Given I feed <food>',
      'Examples:',
      '| food |',
      '| apple |',
      '| banana |',
      '| cherry |',
    ].join('\n');

    it('counts each Examples row as its own scenario when outlineExecutionStatuses is set', () => {
      const items = [
        mockItem({
          executionStatus: 'failed',
          snapshotSteps: { rawContent: outlineContent },
          outlineExecutionStatuses: [
            { row: 0, status: 'passed' },
            { row: 1, status: 'passed' },
            { row: 2, status: 'failed' },
          ],
        }),
      ];
      const summary = (service as any).computeExecutionSummary(items);
      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.byExecutionStatus).toEqual({ passed: 2, failed: 1 });
    });

    it('falls back to legacy executionStatus for rows missing from outlineExecutionStatuses', () => {
      const items = [
        mockItem({
          executionStatus: 'failed',
          snapshotSteps: { rawContent: outlineContent },
          outlineExecutionStatuses: [{ row: 1, status: 'passed' }],
        }),
      ];
      const summary = (service as any).computeExecutionSummary(items);
      expect(summary.total).toBe(3);
      expect(summary.byExecutionStatus).toEqual({ failed: 2, passed: 1 });
    });

    it('still treats a regular scenario as a single entry', () => {
      const items = [mockItem({ executionStatus: 'passed' })];
      const summary = (service as any).computeExecutionSummary(items);
      expect(summary.total).toBe(1);
      expect(summary.byExecutionStatus).toEqual({ passed: 1 });
    });

    it('counts each Examples row individually from stepStatuses (no outlineExecutionStatuses set)', () => {
      const items = [
        mockItem({
          executionStatus: 'not_executed',
          snapshotSteps: { rawContent: outlineContent },
          outlineExecutionStatuses: null,
          stepStatuses: JSON.stringify([
            { index: 0, status: 'passed', outlineRow: 0 },
            { index: 0, status: 'failed', outlineRow: 1 },
            { index: 0, status: 'skipped', outlineRow: 2 },
          ]),
        }),
      ];
      const summary = (service as any).computeExecutionSummary(items);
      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.byExecutionStatus).toEqual({ passed: 1, failed: 1, skipped: 1 });
    });
  });

  describe('remove()', () => {
    it('deletes stored artifacts across ALL executions of the run', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      runRepo.remove.mockResolvedValue(undefined);
      const qb = artifactRepo.createQueryBuilder();
      qb.getMany.mockResolvedValue([
        { storedName: 'current-exec-key' },
        { storedName: 'old-exec-key' },
      ]);

      await service.remove(1, { id: null, sub: null });

      expect(storage.delete).toHaveBeenCalledWith('current-exec-key');
      expect(storage.delete).toHaveBeenCalledWith('old-exec-key');
      expect(runRepo.remove).toHaveBeenCalled();
    });

    it('throws NotFoundException when run not found', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(service.remove(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });
  });

  describe('uploadArtifact()', () => {
    const makeFile = (overrides: Partial<Express.Multer.File> = {}): Express.Multer.File =>
      ({
        originalname: 'photo.png',
        mimetype: 'image/png',
        buffer: Buffer.from('fake'),
        size: 4,
        fieldname: 'file',
        encoding: '7bit',
        ...overrides,
      } as Express.Multer.File);

    it('rejects an HTML file without touching storage or the artifact repo', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem());
      const file = makeFile({ originalname: 'poc.html', mimetype: 'text/html' });

      await expect(service.uploadArtifact(1, file, 'some-key.html')).rejects.toThrow(BadRequestException);

      expect(storage.upload).not.toHaveBeenCalled();
      expect(artifactRepo.save).not.toHaveBeenCalled();
    });

    it('accepts a PNG file and saves it with the declared mimetype', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem());
      artifactRepo.save.mockImplementation(async (a: any) => ({ id: 1, ...a }));
      const file = makeFile();

      const result = await service.uploadArtifact(1, file, 'some-key.png');

      expect(storage.upload).toHaveBeenCalledWith(file.buffer, 'some-key.png', 'image/png');
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/png' }));
      expect(result.mimeType).toBe('image/png');
    });
  });

  describe('GitHub dispatch', () => {
    it('includes comma-separated test case refs in workflow inputs', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'feature/dispatch',
        items: [
          mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any }),
          mockItem({ id: 11, testCaseId: 6, testCase: { refId: 'TC-205' } as any }),
          mockItem({ id: 12, testCaseId: 7, testCase: { refId: 'TC-309' } as any }),
        ],
      } as any);
      const updatedRun = mockRun({ ...run, status: 'pending', startedAt: FIXED_DATE } as any);

      // findOne is hit three times: the source run, the run reloaded inside
      // startNewExecution, then the final dispatched run.
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(service, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(updatedRun);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value) => value);
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
      } as any);

      await service.dispatchToGithub(1, { id: 7, sub: null });

      expect(global.fetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/testsaurus/qa-workflows/actions/workflows/.github%2Fworkflows%2Frun-tests.yml/dispatches',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
          body: expect.any(String),
        }),
      );
      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body)).toEqual({
        ref: 'feature/dispatch',
        inputs: {
          testsaurusRunId: '1',
          testsaurusRunName: 'Run — Execution #2 (Run #1)',
          testsaurusProjectId: '10',
          testsaurusSuiteId: '2',
          testsaurusTestCases: 'TC-101,TC-205,TC-309',
        },
      });
    });

    it('skips missing and blank test case refs when building workflow inputs', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [
          mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any }),
          mockItem({ id: 11, testCaseId: 6, testCase: { refId: '   ' } as any }),
          mockItem({ id: 12, testCaseId: 7, testCase: { refId: null } as any }),
          mockItem({ id: 13, testCaseId: 8, testCase: { refId: ' TC-309 ' } as any }),
        ],
      } as any);
      const updatedRun = mockRun({ ...run, status: 'pending', startedAt: FIXED_DATE } as any);

      // findOne is hit three times: the source run, the run reloaded inside
      // startNewExecution, then the final dispatched run.
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(service, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(updatedRun);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value) => value);
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
      } as any);

      await service.dispatchToGithub(1, { id: 7, sub: null });

      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body)).toEqual({
        ref: 'main',
        inputs: {
          testsaurusRunId: '1',
          testsaurusRunName: 'Run — Execution #2 (Run #1)',
          testsaurusProjectId: '10',
          testsaurusSuiteId: '2',
          testsaurusTestCases: 'TC-101,TC-309',
        },
      });
    });

    it('opens a new execution after the dispatch succeeds', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(service, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      const resetSpy = vi.spyOn(service as any, 'resetExecutionItems');
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await service.dispatchToGithub(1, { id: 7, sub: null });

      // A new execution is claimed in a transaction rather than the current one
      // being wiped, so prior builds stay in history.
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(resetSpy).not.toHaveBeenCalled();
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 101, status: 'pending' }),
      );
    });

    it('dispatches into the pristine first execution instead of opening a second one', async () => {
      // A freshly created run owns an empty execution #1. Triggering GitHub must
      // fill that one in, not strand it behind a #2 that nothing ever ran.
      const run = mockRun({
        id: 56,
        name: 'Lan',
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(service, 'findOne').mockResolvedValue(run);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      const startSpy = vi.spyOn(service, 'startNewExecution');
      const resetSpy = vi.spyOn(service as any, 'resetExecutionItems');
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await service.dispatchToGithub(56, { id: 7, sub: null });

      expect(startSpy).not.toHaveBeenCalled();
      // Nothing has run in it yet, so there are no stale results to clear.
      expect(resetSpy).not.toHaveBeenCalled();
      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusRunName).toBe('Lan — Execution #1 (Run #56)');
      // The run's own execution #1 is the one marked pending and dispatched.
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 100, executionIndex: 1, status: 'pending', trigger: 'github' }),
      );
    });

    it('labels the workflow with the run name and the execution it will report into', async () => {
      const run = triggeredRun({
        id: 56,
        name: 'Lan',
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(service, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      // Existing max executionIndex is 1, so the dispatch announces #2.
      executionRepo.createQueryBuilder().getRawOne.mockResolvedValue({ max: '1' });
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await service.dispatchToGithub(56, { id: 7, sub: null });

      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusRunName).toBe('Lan — Execution #2 (Run #56)');
    });

    it('labels a re-run with the execution being re-run, not a new one', async () => {
      const run = mockRun({
        id: 56,
        name: 'Lan',
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: mockExecution({ id: 100, executionIndex: 3, status: 'failed' }),
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(service, 'findOne').mockResolvedValue(run);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      vi.spyOn(service as any, 'resetExecutionItems').mockResolvedValue([]);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await service.rerunGithubBuild(56, { id: 7, sub: null }, 100);

      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusRunName).toBe('Lan — Execution #3 (Run #56)');
    });

    it('returns without waiting on run correlation', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(service, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun);
      // Correlation is deliberately slow — the dispatch must not await it.
      const correlate = vi
        .spyOn(service as any, 'correlateGithubRun')
        .mockImplementation(() => new Promise(() => {}));
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      // Resolves despite correlation never settling.
      await service.dispatchToGithub(1, { id: 7, sub: null });

      expect(correlate).toHaveBeenCalledWith(1, 101, expect.objectContaining({ repoName: 'qa-workflows' }));
      // Only the dispatch POST — no correlation lookup on the request path.
      expect((global.fetch as any).mock.calls).toHaveLength(1);
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending', githubRunId: null }),
      );
    });

    it('correlateGithubRun retries, then stores the run id on the execution', async () => {
      const execution = mockExecution({ id: 101, executionIndex: 2, status: 'pending', commit: null });
      executionRepo.findOne.mockResolvedValue(execution);
      executionRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, currentExecutionId: 999 } as any));
      const find = vi
        .spyOn(service as any, 'findLatestGithubRun')
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 424242, html_url: 'https://github.com/run/424242' });
      const wait = vi.spyOn(service as any, 'wait').mockResolvedValue(undefined);

      await (service as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(find).toHaveBeenCalledTimes(2);
      expect(wait).toHaveBeenCalledWith(2000);
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 101,
          githubRunId: '424242',
          githubWorkflowUrl: 'https://github.com/run/424242',
        }),
      );
    });

    it('correlateGithubRun leaves an execution that already finished alone', async () => {
      // Ingest beat the correlation — the results are in, do not touch it.
      executionRepo.findOne.mockResolvedValue(
        mockExecution({ id: 101, status: 'completed', githubRunId: null }),
      );
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue({ id: 7, html_url: 'u' });

      await (service as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('rerunGithubBuild re-dispatches the targeted execution in place', async () => {
      const targetExecution = mockExecution({ id: 100, executionIndex: 3, status: 'failed' });
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        // Execution #3 selected while #5 is the run's current build.
        currentExecutionId: 500,
        currentExecution: targetExecution,
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(service, 'findOne').mockResolvedValue(run);
      vi.spyOn(service as any, 'findLatestGithubRun').mockResolvedValue(null);
      const resetSpy = vi.spyOn(service as any, 'resetExecutionItems').mockResolvedValue([]);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      runRepo.save.mockImplementation(async (value: any) => value);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await service.rerunGithubBuild(1, { id: 7, sub: null }, 100);

      // No new execution is claimed, and the targeted build is wiped for reuse.
      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(resetSpy).toHaveBeenCalledWith(targetExecution);
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 100, executionIndex: 3, status: 'pending' }),
      );
      // The run mirrors only its current build, so #5's run-level state is untouched.
      expect(runRepo.update).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        { id: 7, sub: null },
        expect.objectContaining({ action: 'github_rerun', executionIndex: 3 }),
      );
    });

    it('rerunGithubBuild leaves results intact when the dispatch is rejected', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: mockExecution({ id: 100, executionIndex: 3, status: 'failed' }),
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(service, 'findOne').mockResolvedValue(run);
      const resetSpy = vi.spyOn(service as any, 'resetExecutionItems').mockResolvedValue([]);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      global.fetch = vi.fn().mockResolvedValue({ ok: false, text: async () => 'boom' } as any);

      await expect(service.rerunGithubBuild(1, { id: 7, sub: null }, 100)).rejects.toThrow(
        /GitHub workflow dispatch failed/,
      );
      expect(resetSpy).not.toHaveBeenCalled();
      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('does not create an execution when the dispatch is rejected', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [mockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(service, 'findOne').mockResolvedValue(run);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
      projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
      workflowRepo.findOne.mockResolvedValue({
        id: 3,
        suiteId: 2,
        githubRepoName: 'qa-workflows',
        defaultBranch: 'main',
        workflowFile: '.github/workflows/run-tests.yml',
      } as any);
      global.fetch = vi.fn().mockResolvedValue({ ok: false, text: async () => 'boom' } as any);

      await expect(service.dispatchToGithub(1, { id: 7, sub: null })).rejects.toThrow(
        /GitHub workflow dispatch failed/,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('Bamboo integration', () => {
    it('runNewBambooBuild starts a new execution on the SAME run and stores bamboo metadata', async () => {
      const sourceRun = mockRun({
        executionMode: 'automated',
        testSuiteBambooPlanId: 3,
        testSuiteBambooPlan: { id: 3, planKey: 'APP-PLAN' } as any,
      } as any);
      runRepo.findOne.mockResolvedValue(sourceRun);
      runRepo.save.mockImplementation(async (value: any) => value);
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      executionRepo.findOne.mockImplementation(async ({ where }: any = {}) =>
        mockExecution({ id: where?.id ?? 101, executionIndex: 2, status: 'created' }),
      );
      bambooBuildRepo.findOne.mockResolvedValue(null);
      bambooBuildRepo.save.mockResolvedValue({ id: 9 });
      usersService.resolveBambooCredentials.mockResolvedValue({ baseUrl: 'https://bamboo', token: 'pat-1' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildNumber: 42, buildResultKey: 'APP-PLAN-42', link: { href: 'https://bamboo/browse/APP-PLAN-42' } }),
      } as any);

      const result = await service.runNewBambooBuild(1, { id: 7, sub: null });

      // A new execution is claimed inside a transaction — no run clone.
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(usersService.resolveBambooCredentials).toHaveBeenCalledWith(7);
      expect(global.fetch).toHaveBeenCalledWith(
        'https://bamboo/rest/api/latest/queue/APP-PLAN.json?bamboo.variable.QA_TEST_RUN_ID=1',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer pat-1',
          }),
        }),
      );
      expect(bambooBuildRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunId: 1,
        planKey: 'APP-PLAN',
        buildNumber: '42',
        testRunExecutionId: expect.any(Number),
      }));
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending' }));
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        { id: 7, sub: null },
        expect.objectContaining({ action: 'bamboo_run_new' }),
      );
      expect(result.id).toBe(1);
    });

    it('rerunBambooBuild queues the targeted execution build, resets its items and leaves the run name alone', async () => {
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, executionMode: 'automated', name: 'Nightly' } as any));
      runRepo.save.mockImplementation(async (value: any) => value);
      const staleItem = mockItem({ id: 55, executionStatus: 'failed', notes: 'old notes' });
      itemRepo.find.mockResolvedValue([staleItem]);
      itemRepo.save.mockImplementation(async (items: any) => items);
      artifactRepo.find.mockResolvedValue([{ id: 4, storedName: 'stale-artifact' }]);
      bambooBuildRepo.findOne.mockResolvedValue({ id: 3, testRunId: 1, testRunExecutionId: 100, planKey: 'APP-PLAN', buildNumber: '10', buildResultKey: 'APP-PLAN-10' });
      bambooBuildRepo.save.mockResolvedValue({ id: 3 });
      usersService.resolveBambooCredentials.mockResolvedValue({ baseUrl: 'https://bamboo', token: 'pat-1' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildNumber: 11, buildResultKey: 'APP-PLAN-11', link: { href: 'https://bamboo/browse/APP-PLAN-11' } }),
      } as any);

      const result = await service.rerunBambooBuild(1, { id: 7, sub: null });

      expect(bambooBuildRepo.findOne).toHaveBeenCalledWith({ where: { testRunExecutionId: 100 } });
      expect(global.fetch).toHaveBeenCalledWith(
        'https://bamboo/rest/api/latest/queue/APP-PLAN-10.json?bamboo.variable.QA_TEST_RUN_ID=1',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer pat-1',
          }),
        }),
      );
      // The targeted execution's previous results are wiped before ingest.
      expect(storage.delete).toHaveBeenCalledWith('stale-artifact');
      expect(itemRepo.save).toHaveBeenCalledWith([
        expect.objectContaining({ id: 55, executionStatus: 'not_executed', notes: null }),
      ]);
      expect(bambooBuildRepo.save).toHaveBeenCalledWith(expect.objectContaining({ testRunId: 1, buildNumber: '11' }));
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        status: 'pending',
        githubRunId: null,
        githubWorkflowUrl: null,
        githubCheckRunId: null,
      }));
      // The run mirrors the current execution — and the name is not rewritten.
      // Only the mirrored columns are written — the run entity (and its name) is untouched.
      expect(runRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'pending' }));
      expect(runRepo.save).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        { id: 7, sub: null },
        expect.objectContaining({ action: 'bamboo_rerun' }),
      );
      expect(result.id).toBe(1);
    });

    it('rerunBambooBuild does NOT move the run status when an old execution is re-run', async () => {
      // Selected execution 90 is historical; the run's current execution is 100.
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, executionMode: 'automated', status: 'completed' } as any));
      executionRepo.findOne.mockResolvedValue(mockExecution({ id: 90, executionIndex: 1, status: 'failed' }));
      itemRepo.find.mockResolvedValue([]);
      bambooBuildRepo.findOne.mockResolvedValue({ id: 3, testRunId: 1, testRunExecutionId: 90, planKey: 'APP-PLAN', buildNumber: '10', buildResultKey: 'APP-PLAN-10' });
      bambooBuildRepo.save.mockResolvedValue({ id: 3 });
      usersService.resolveBambooCredentials.mockResolvedValue({ baseUrl: 'https://bamboo', token: 'pat-1' });
      global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ buildNumber: 11, buildResultKey: 'APP-PLAN-11', link: { href: 'https://bamboo' } }),
      } as any);

      await service.rerunBambooBuild(1, { id: 7, sub: null }, 90);

      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 90, status: 'pending' }));
      expect(runRepo.update).not.toHaveBeenCalled();
    });

    it('runNewBambooBuild rejects requests without an authenticated actor id', async () => {
      runRepo.findOne.mockResolvedValue(mockRun({
        executionMode: 'automated',
        testSuiteBambooPlanId: 3,
        testSuiteBambooPlan: { id: 3, planKey: 'APP-PLAN' } as any,
      } as any));

      await expect(service.runNewBambooBuild(1, { id: null, sub: null })).rejects.toThrow(BadRequestException);
      expect(usersService.resolveBambooCredentials).not.toHaveBeenCalled();
    });
  });

  describe('Bamboo ingest', () => {
    it('ingests normalized Bamboo results and updates run items and metadata', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [
          mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'not_executed' } as any),
          mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'not_executed' } as any),
        ],
        bambooBuild: { id: 9, testRunId: 1, planKey: 'APP-PLAN', buildNumber: '42', buildResultKey: 'APP-PLAN-42', buildUrl: null } as any,
      } as any);

      runRepo.findOne
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(mockRun({
          id: 1,
          executionMode: 'automated',
          status: 'failed',
          branch: 'main',
          commit: 'abc123',
          items: [
            mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
            mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
          ],
          bambooBuild: { id: 9, testRunId: 1, planKey: 'APP-PLAN', buildNumber: '43', buildResultKey: 'APP-PLAN-43', buildUrl: 'https://bamboo/browse/APP-PLAN-43' } as any,
        } as any));
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
        mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
      ]);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      bambooBuildRepo.findOne.mockResolvedValue({ id: 9, testRunId: 1, planKey: 'APP-PLAN', buildNumber: '42', buildResultKey: 'APP-PLAN-42', buildUrl: null });
      bambooBuildRepo.save.mockResolvedValue({ id: 9 });
      const publishGithubCheckSpy = vi.spyOn(service as any, 'publishGithubCheck');

      const result = await (service as any).ingestBambooResults({
        runId: 1,
        buildNumber: '43',
        buildResultKey: 'APP-PLAN-43',
        buildUrl: 'https://bamboo/browse/APP-PLAN-43',
        branch: 'main',
        commitSha: 'abc123',
        idempotencyKey: 'bamboo-1',
        results: [
          { title: 'Login works', status: 'passed', durationMs: 1200 },
          { title: 'Logout works', status: 'failed', errorLog: 'assertion failed' },
        ],
      });

      expect(itemRepo.save).toHaveBeenCalled();
      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({
        status: 'failed',
        branch: 'main',
        commit: 'abc123',
      }));
      expect(bambooBuildRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunId: 1,
        buildNumber: '43',
        buildResultKey: 'APP-PLAN-43',
      }));
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        idempotencyKey: 'bamboo-1',
        testRunId: 1,
      }));
      expect(publishGithubCheckSpy).not.toHaveBeenCalled();
      expect(result.status).toBe('failed');
    });

    it('ingests Bamboo JUnit XML uploads', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [
          mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'not_executed' } as any),
          mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'not_executed' } as any),
        ],
      } as any);

      runRepo.findOne
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(mockRun({
          id: 1,
          executionMode: 'automated',
          status: 'failed',
          items: [
            mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
            mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
          ],
        } as any));
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
        mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
      ]);
      ingestRepo.save.mockResolvedValue({ id: 1 });

      const file = {
        originalname: 'junit.xml',
        mimetype: 'application/xml',
        buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="Login works" time="1.2" />
    <testcase name="Logout works" time="0.5">
      <failure message="logout failed">stack trace</failure>
    </testcase>
  </testsuite>
</testsuites>`),
      };

      const result = await (service as any).ingestBambooJunitFile(
        {
          runId: 1,
          idempotencyKey: 'bamboo-xml-1',
          buildResultKey: 'APP-PLAN-43',
        },
        file,
      );

      expect(itemRepo.save).toHaveBeenCalled();
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        idempotencyKey: 'bamboo-xml-1',
      }));
      expect(result.status).toBe('failed');
    });

    it('rejects Bamboo ingest with no results', async () => {
      await expect((service as any).ingestBambooResults({
        runId: 1,
        results: [],
      })).rejects.toThrow(BadRequestException);
    });

    it('rejects invalid Bamboo JUnit XML uploads', async () => {
      await expect((service as any).ingestBambooJunitFile(
        { runId: 1, idempotencyKey: 'bad-xml' },
        {
          originalname: 'junit.xml',
          mimetype: 'application/xml',
          buffer: Buffer.from('<testsuites><testsuite><testcase></testsuite>'),
        },
      )).rejects.toThrow(BadRequestException);
    });

    it('returns the existing run for Bamboo ingest idempotency replays', async () => {
      ingestRepo.findOne.mockResolvedValue({ testRunId: 1 });
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, executionMode: 'automated', status: 'completed', items: [] } as any));

      const result = await (service as any).ingestBambooResults({
        runId: 1,
        idempotencyKey: 'replay-1',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      expect(itemRepo.save).not.toHaveBeenCalled();
      expect(result.id).toBe(1);
    });
  });

  describe('GitHub ingest', () => {
    it('ingests GitHub JUnit XML uploads and preserves GitHub metadata behavior', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [
          mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'not_executed' } as any),
          mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'not_executed' } as any),
        ],
      } as any);

      runRepo.findOne
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(mockRun({
          id: 1,
          executionMode: 'automated',
          status: 'failed',
          githubRunId: '321',
          githubWorkflowUrl: 'https://github.example/run/321',
          branch: 'main',
          commit: 'abc123',
          items: [
            mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
            mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
          ],
        } as any));
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
        mockItem({ id: 11, testCaseId: 6, snapshotTitle: 'Logout works', executionStatus: 'failed' } as any),
      ]);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      const publishGithubCheckSpy = vi.spyOn(service as any, 'publishGithubCheck').mockResolvedValue(undefined);

      const file = {
        originalname: 'junit.xml',
        mimetype: 'application/xml',
        buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="Login works" time="1.2" />
    <testcase name="Logout works" time="0.5">
      <failure message="logout failed">stack trace</failure>
    </testcase>
  </testsuite>
</testsuites>`),
      };

      const result = await (service as any).ingestGithubJunitFile(
        {
          runId: 1,
          idempotencyKey: 'github-xml-1',
          githubRunId: '321',
          githubWorkflowUrl: 'https://github.example/run/321',
          branch: 'main',
          commitSha: 'abc123',
        },
        file,
      );

      expect(itemRepo.save).toHaveBeenCalled();
      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({
        status: 'failed',
        githubRunId: '321',
        githubWorkflowUrl: 'https://github.example/run/321',
        branch: 'main',
        commit: 'abc123',
      }));
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        idempotencyKey: 'github-xml-1',
        testRunId: 1,
      }));
      expect(publishGithubCheckSpy).toHaveBeenCalled();
      expect(result.status).toBe('failed');
    });

    it('ingests GitHub QA artifact zips and uploads Allure attachments', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [
          mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'not_executed' } as any),
        ],
      } as any);

      runRepo.findOne
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(mockRun({
          id: 1,
          executionMode: 'automated',
          status: 'completed',
          githubRunId: '456',
          githubWorkflowUrl: 'https://github.example/run/456',
          branch: 'main',
          commit: 'def456',
          items: [
            mockItem({
              id: 10,
              testCaseId: 5,
              snapshotTitle: 'Login works',
              executionStatus: 'passed',
              snapshotStepsList: [{ index: 0, text: 'Given I log in' }],
              testCase: { title: 'Login works' } as any,
            } as any),
          ],
        } as any));
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
      ]);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);
      const publishGithubCheckSpy = vi.spyOn(service as any, 'publishGithubCheck').mockResolvedValue(undefined);

      const zip = new JSZip();
      zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="Login works" time="1.2" />
  </testsuite>
</testsuites>`);
      zip.file('allure/results/attachment.png', Buffer.from('png-bytes'));
      zip.file('allure/results/test-result.json', JSON.stringify({
        name: 'Login works',
        steps: [
          {
            name: 'Given I log in',
            attachments: [
              { name: 'Screenshot', source: 'attachment.png', type: 'image/png' },
            ],
          },
        ],
      }));
      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      (service as any).qaReportsStorage = {
        getObjectBuffer: vi.fn().mockResolvedValue({ buffer: zipBuffer }),
      };

      const result = await (service as any).ingestGithubQaArtifact(
        {
          runId: 1,
          idempotencyKey: 'github-zip-1',
          githubRunId: '456',
          githubWorkflowUrl: 'https://github.example/run/456',
          branch: 'main',
          commitSha: 'def456',
          qaReportsArtifact: 'reports/github-run.zip',
        },
      );

      expect(itemRepo.save).toHaveBeenCalled();
      expect(storage.upload).toHaveBeenCalledWith(expect.any(Buffer), expect.stringContaining('attachment.png'), 'image/png');
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunItemId: 10,
        originalName: 'Screenshot',
        mimeType: 'image/png',
        stepIndex: null,
      }));
      expect(publishGithubCheckSpy).toHaveBeenCalled();
      expect(result.status).toBe('completed');
    });

    it('retries GitHub QA artifact ingest with the same idempotency key after a mid-attachment failure', async () => {
      const makeRun = () => mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [
          mockItem({
            id: 10,
            testCaseId: 5,
            snapshotTitle: 'Login works',
            executionStatus: 'not_executed',
            snapshotStepsList: [{ index: 0, text: 'Given I log in' }],
            testCase: { title: 'Login works' } as any,
          } as any),
        ],
      } as any);

      runRepo.findOne.mockImplementation(async () => makeRun());
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 10, testCaseId: 5, snapshotTitle: 'Login works', executionStatus: 'passed' } as any),
      ]);
      vi.spyOn(service as any, 'publishGithubCheck').mockResolvedValue(undefined);

      const zip = new JSZip();
      zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="Login works" time="1.2" />
  </testsuite>
</testsuites>`);
      zip.file('allure/results/first.png', Buffer.from('first-image'));
      zip.file('allure/results/second.png', Buffer.from('second-image'));
      zip.file('allure/results/test-result.json', JSON.stringify({
        name: 'Login works',
        attachments: [
          { name: 'First screenshot', source: 'first.png', type: 'image/png' },
          { name: 'Second screenshot', source: 'second.png', type: 'image/png' },
        ],
      }));
      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      (service as any).qaReportsStorage = {
        getObjectBuffer: vi.fn().mockResolvedValue({ buffer: zipBuffer }),
      };

      const savedArtifactKeys = new Set<string>();
      let failSecondArtifact = true;
      artifactRepo.findOne.mockImplementation(async ({ where }: any) =>
        savedArtifactKeys.has(where.storedName)
          ? { id: savedArtifactKeys.size, testRunItemId: where.testRunItemId, storedName: where.storedName }
          : null,
      );
      artifactRepo.save.mockImplementation(async (artifact: any) => {
        if (artifact.originalName === 'Second screenshot' && failSecondArtifact) {
          failSecondArtifact = false;
          throw new Error('artifact save failed');
        }
        savedArtifactKeys.add(artifact.storedName);
        return artifact;
      });
      storage.upload.mockResolvedValue(undefined);
      ingestRepo.save.mockResolvedValue({ id: 1 });

      const payload = {
        runId: 1,
        idempotencyKey: 'github-zip-retry',
        githubRunId: '789',
        githubWorkflowUrl: 'https://github.example/run/789',
        branch: 'main',
        commitSha: 'retry123',
        qaReportsArtifact: 'reports/github-run.zip',
      };

      await expect((service as any).ingestGithubQaArtifact(payload)).rejects.toThrow('artifact save failed');
      expect(ingestRepo.save).not.toHaveBeenCalled();

      const result = await (service as any).ingestGithubQaArtifact(payload);

      expect(ingestRepo.save).toHaveBeenCalledTimes(1);
      expect(artifactRepo.save.mock.calls.filter(([artifact]) => artifact.originalName === 'First screenshot')).toHaveLength(1);
      expect(artifactRepo.save.mock.calls.filter(([artifact]) => artifact.originalName === 'Second screenshot')).toHaveLength(2);
      expect(storage.upload.mock.calls.filter(([, key]) => String(key).includes('first.png'))).toHaveLength(1);
      expect(storage.upload.mock.calls.filter(([, key]) => String(key).includes('second.png'))).toHaveLength(2);
      expect(result.id).toBe(1);
    });

    it('rejects invalid GitHub JUnit XML uploads', async () => {

      await expect((service as any).ingestGithubJunitFile(
        { runId: 1, idempotencyKey: 'bad-github-xml' },
        {
          originalname: 'junit.xml',
          mimetype: 'application/xml',
          buffer: Buffer.from('<testsuites><testsuite><testcase></testsuite>'),
        },
      )).rejects.toThrow(BadRequestException);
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
      executionRepo.findOne.mockResolvedValue(mockExecution({ status: 'completed' }));
      testCaseRepo.findByIds.mockResolvedValue([{ id: 6, projectId: 10 }]);
      itemRepo.save.mockResolvedValue([mockItem({ id: 2, testCaseId: 6 })]);
      itemRepo.find
        .mockResolvedValueOnce([mockItem({ id: 1, executionStatus: 'not_executed' })])
        .mockResolvedValueOnce([mockItem({ id: 2, testCaseId: 6, executionStatus: 'not_executed', testCase: { id: 6 } as any })]);

      await service.addItems(1, [6] as any, { id: null, sub: null });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'not_started' }));
    });
  });

  describe('removeItem()', () => {
    it('reconciles manual run status after removing an item', async () => {
      const run = mockRun({ executionMode: 'manual', status: 'completed' } as any);
      const item = mockItem({ id: 9, testRunId: 1, testCaseId: 5, testRun: run as any, artifacts: [] as any });
      itemRepo.findOne.mockResolvedValue(item);
      executionRepo.findOne.mockResolvedValue(mockExecution({ status: 'completed' }));
      itemRepo.remove.mockResolvedValue(undefined);
      itemRepo.find.mockResolvedValue([]);

      await service.removeItem(9, { id: null, sub: null });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'not_started' }));
    });
  });

  describe('startNewExecution()', () => {
    it('claims the next index, clones membership with refreshed content, and flips currentExecutionId', async () => {
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', currentExecutionId: 100 }));
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunItem) return [mockItem({ id: 10, testCaseId: 5, executionStatus: 'failed' })];
        if (entity === TestCase) return [{ id: 5, title: 'Fresh title', content: 'Given fresh', tags: [], folderId: 3 }];
        return [];
      });
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value.map((entry: any, idx: number) => ({ id: idx + 500, ...entry })) : { id: 101, ...value },
      );
      runRepo.findOne.mockResolvedValue(mockRun({ currentExecutionId: 101 }));
      executionRepo.findOne.mockResolvedValue(mockExecution({ id: 101, executionIndex: 2 }));

      const result = await service.startNewExecution(1, { id: 7, sub: null });

      // New execution claimed as MAX(index)+1 inside the transaction.
      expect(em.create).toHaveBeenCalledWith(TestRunExecution, expect.objectContaining({
        testRunId: 1,
        executionIndex: 2,
        status: 'not_started',
        createdByUserId: 7,
      }));
      // Items are recreated from the LIVE test case content, reset to not_executed.
      const itemCreateCall = em.create.mock.calls.find(([entity]: any[]) => entity === TestRunItem);
      expect(itemCreateCall?.[1]).toEqual(expect.objectContaining({
        testCaseId: 5,
        snapshotTitle: 'Fresh title',
        executionStatus: 'not_executed',
        notes: null,
      }));
      // Fresh snapshot rows belong to the new execution — old ones are untouched.
      const snapshotCreateCall = em.create.mock.calls.find(([entity]: any[]) => entity === TestRunSnapshot);
      expect(snapshotCreateCall?.[1]).toEqual(expect.objectContaining({ snapshotTitle: 'Fresh title' }));
      expect(em.update).toHaveBeenCalledWith(TestRun, 1, expect.objectContaining({
        currentExecutionId: 101,
        startedAt: null,
        finishedAt: null,
        githubRunId: null,
      }));
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun', 1, 10, 'updated', { id: 7, sub: null },
        expect.objectContaining({ action: 'execution_started' }),
      );
      expect(result.id).toBe(1);
    });

    it('throws NotFoundException when the run does not exist', async () => {
      em.findOne.mockResolvedValue(null);

      await expect(service.startNewExecution(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });
  });

  describe('listExecutions() / findExecution()', () => {
    it('lists executions DESC with summaries and without items, default limit 5', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findAndCount.mockResolvedValue([
        [mockExecution({ id: 101, executionIndex: 2 }), mockExecution({ id: 100, executionIndex: 1 })],
        7,
      ]);
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'passed' })]);

      const result = await service.listExecutions(1, {});

      expect(executionRepo.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunId: 1 },
        order: { executionIndex: 'DESC' },
        take: 5,
        skip: 0,
      }));
      expect(result.data).toHaveLength(2);
      expect(result.data[0].summary).toEqual({ total: 1, executed: 1, byExecutionStatus: { passed: 1 } });
      expect(result.meta).toEqual({ page: 1, limit: 5, total: 7, pages: 2 });
    });

    it('filters by executionIndex when index is passed', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findAndCount.mockResolvedValue([[mockExecution({ id: 90, executionIndex: 3 })], 1]);

      await service.listExecutions(1, { index: 3 });

      expect(executionRepo.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunId: 1, executionIndex: 3 },
      }));
    });

    it('findExecution returns the full execution with items and 404s across runs', async () => {
      executionRepo.findOne.mockResolvedValueOnce(mockExecution({ id: 90 }));
      itemRepo.find.mockResolvedValue([mockItem({ testRunExecutionId: 90 })]);

      const execution = await service.findExecution(1, 90);
      expect(execution.items).toHaveLength(1);
      expect(execution.summary).toBeDefined();

      executionRepo.findOne.mockResolvedValueOnce(null);
      await expect(service.findExecution(1, 999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('ingest routing to executions', () => {
    it('routes a bamboo ingest to the OLD execution matching buildResultKey while a newer one is current', async () => {
      const run = mockRun({ id: 1, executionMode: 'automated', status: 'created', currentExecutionId: 101 } as any);
      runRepo.findOne.mockResolvedValue(run);
      ingestRepo.findOne.mockResolvedValue(null);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      // current execution = 101; the stale build key belongs to execution 90
      executionRepo.findOne.mockImplementation(async ({ where }: any = {}) =>
        mockExecution({ id: where?.id ?? 101, executionIndex: where?.id === 90 ? 1 : 2 }),
      );
      bambooBuildRepo.findOne.mockImplementation(async ({ where }: any = {}) =>
        where?.buildResultKey === 'APP-PLAN-10' || where?.testRunExecutionId === 90
          ? { id: 3, testRunId: 1, testRunExecutionId: 90, planKey: 'APP-PLAN', buildNumber: '10', buildResultKey: 'APP-PLAN-10' }
          : null,
      );
      const oldItems = [mockItem({ id: 70, testRunExecutionId: 90, snapshotTitle: 'Login works' })];
      itemRepo.find.mockResolvedValue(oldItems);
      itemRepo.save.mockImplementation(async (items: any) => items);

      await (service as any).ingestBambooResults({
        runId: 1,
        idempotencyKey: 'old-build-rerun',
        buildResultKey: 'APP-PLAN-10',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      // The old execution received the results and was finalized…
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 90, status: 'completed' }));
      // …but the run (mirroring current execution 101) was NOT moved.
      expect(runRepo.update).not.toHaveBeenCalled();
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({ testRunExecutionId: 90 }));
    });

    it('falls back to the current execution when no build key matches', async () => {
      const run = mockRun({ id: 1, executionMode: 'automated', status: 'pending' } as any);
      runRepo.findOne.mockResolvedValue(run);
      runRepo.save.mockImplementation(async (value: any) => value);
      ingestRepo.findOne.mockResolvedValue(null);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      bambooBuildRepo.findOne.mockResolvedValue(null);
      itemRepo.find.mockResolvedValue([mockItem({ snapshotTitle: 'Login works' })]);
      itemRepo.save.mockImplementation(async (items: any) => items);

      await (service as any).ingestBambooResults({
        runId: 1,
        idempotencyKey: 'external-build',
        buildResultKey: 'UNKNOWN-KEY-7',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      // Routed to the current execution → the run mirror moves too.
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 100, status: 'completed' }));
      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });
  });

  describe('item updates on historical executions', () => {
    it('reconciles the item execution but never moves the run when the item belongs to an old build', async () => {
      const item = mockItem({ id: 9, testRunExecutionId: 90, executionStatus: 'not_executed', testCase: { projectId: 10 } as any });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'completed', currentExecutionId: 100 } as any));
      executionRepo.findOne.mockResolvedValue(mockExecution({ id: 90, executionIndex: 1, status: 'completed' }));
      itemRepo.find.mockResolvedValue([mockItem({ id: 9, testRunExecutionId: 90, executionStatus: 'passed' })]);

      const result = await service.updateItemInRun(1, 9, { executionStatus: 'passed' } as any, { id: null, sub: null });

      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 90 }));
      expect(runRepo.update).not.toHaveBeenCalled();
      expect(result.execution).toEqual(expect.objectContaining({ id: 90, executionIndex: 1 }));
      expect(result.run.status).toBe('completed');
    });
  });
});
