import { TestRunRemoval } from '../src/test-execution/domain/test-run-removal';
import { GithubResultsIngestion } from '../src/test-execution/domain/github-results-ingestion';
import { ExecutionStarter } from '../src/test-execution/domain/execution-starter';
import { StopGithubBuildUseCase } from '../src/test-execution/features/stop-github-build/stop-github-build.use-case';
import { RerunGithubBuildUseCase } from '../src/test-execution/features/rerun-github-build/rerun-github-build.use-case';
import { DispatchTestRunToGithubUseCase } from '../src/test-execution/features/dispatch-test-run-to-github/dispatch-test-run-to-github.use-case';
import { AddTestRunAutomationAssignmentsUseCase } from '../src/test-execution/features/add-test-run-automation-assignments/add-test-run-automation-assignments.use-case';
import { UpdateTestRunAutomationConfigurationUseCase } from '../src/test-execution/features/update-test-run-automation-configuration/update-test-run-automation-configuration.use-case';
import { RemoveOutlineExecutionItemUseCase } from '../src/test-execution/features/remove-outline-execution-item/remove-outline-execution-item.use-case';
import { AddOutlineExecutionItemUseCase } from '../src/test-execution/features/add-outline-execution-item/add-outline-execution-item.use-case';
import { GetTestRunExecutionUseCase } from '../src/test-execution/features/get-test-run-execution/get-test-run-execution.use-case';
import { ListTestRunExecutionsUseCase } from '../src/test-execution/features/list-test-run-executions/list-test-run-executions.use-case';
import { RemoveTestRunUseCase } from '../src/test-execution/features/remove-test-run/remove-test-run.use-case';
import { CreateTestRunUseCase } from '../src/test-execution/features/create-test-run/create-test-run.use-case';
import { RemoveTestRunItemUseCase } from '../src/test-execution/features/remove-test-run-item/remove-test-run-item.use-case';
import { AddTestRunItemsUseCase } from '../src/test-execution/features/add-test-run-items/add-test-run-items.use-case';
import { UpdateTestRunItemByTcRefIdUseCase } from '../src/test-execution/features/update-test-run-item-by-tc-ref-id/update-test-run-item-by-tc-ref-id.use-case';
import { UpdateTestRunItemInRunUseCase } from '../src/test-execution/features/update-test-run-item-in-run/update-test-run-item-in-run.use-case';
import { UpdateTestRunItemUseCase } from '../src/test-execution/features/update-test-run-item/update-test-run-item.use-case';
import { AutomatedIngest } from '../src/test-execution/domain/automated-ingest';
import { GithubDispatchPlanner } from '../src/test-execution/domain/github-dispatch-planner';
import { GithubBuilds } from '../src/test-execution/domain/github-builds';
import { TrashScope } from '../src/test-execution/domain/trash-scope';
import { ExecutionPlanning } from '../src/test-execution/domain/execution-planning';
import { ManualExecutionState } from '../src/test-execution/domain/manual-execution-state';
import { IngestResultParsers } from '../src/test-execution/domain/ingest-result-parsers';
import { UploadTestRunArtifactUseCase } from '../src/test-execution/features/upload-test-run-artifact/upload-test-run-artifact.use-case';
import { ListTestRunAutomationBranchesUseCase } from '../src/test-execution/features/list-test-run-automation-branches/list-test-run-automation-branches.use-case';
import { ListTestRunsByTestCaseUseCase } from '../src/test-execution/features/list-test-runs-by-test-case/list-test-runs-by-test-case.use-case';
import { ListTestRunsByProjectUseCase } from '../src/test-execution/features/list-test-runs-by-project/list-test-runs-by-project.use-case';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import JSZip from 'jszip';
import { DataSource } from 'typeorm';
import { executionCatalogFixture } from './fixtures/execution-catalog.fixture';
import { IdentityAuditFacade } from '../src/identity/public/identity-audit.facade';
import { GithubWorkflowClient } from '../src/test-execution/domain/github-workflow.client';
import { IdentityFacade } from '../src/identity/public/identity.facade';
import { DATABASE_TRANSACTION_SCOPES } from '../src/platform/public/database-transaction-scopes';
import { StorageService } from '../src/platform/public/storage.service';
import { Project } from '../src/test-management/domain/project.entity';
import { TestCase } from '../src/test-management/domain/test-case.entity';
import { TestSuiteWorkflow } from '../src/test-management/domain/test-suite-workflow.entity';
import { TestSuite } from '../src/test-management/domain/test-suite.entity';
import { CatalogDiscoveryFacade } from '../src/test-management/public/catalog-discovery.facade';
import { ExecutionCatalogFacade } from '../src/test-management/public/execution-catalog.facade';
import { serializeJobPlanDispatchYaml } from '../src/test-management/public/job-plan-format';
import { TestRunArtifact } from '../src/test-execution/domain/test-run-artifact.entity';
import { TestRunAutomationConfig } from '../src/test-execution/domain/test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from '../src/test-execution/domain/test-run-configured-test-case.entity';
import { TestRunExecution } from '../src/test-execution/domain/test-run-execution.entity';
import { TestRunIngest } from '../src/test-execution/domain/test-run-ingest.entity';
import { TestRunItem } from '../src/test-execution/domain/test-run-item.entity';
import { TestRunSnapshot } from '../src/test-execution/domain/test-run-snapshot.entity';
import { TestRun } from '../src/test-execution/domain/test-run.entity';
import { TestRunReader } from '../src/test-execution/domain/test-run-reader';
import { countExecutableScenarios, deriveOutlineParentStatus } from '../src/test-execution/domain/test-run-support';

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
  ({ id: 1, testRunId: 1, testRunExecutionId: 100, testCaseId: 5, parentOutlineId: null, outlineIdx: null, tcRefId: 'REF-5', executionStatus: 'not_executed', assignedTo: null, notes: null, stepStatuses: null, snapshotBackground: null, jiraTicketId: null, jiraCommentId: null, jiraPostedAt: null, artifacts: [], createdAt: FIXED_DATE, updatedAt: FIXED_DATE, ...overrides } as TestRunItem);

const mockExecutionLayout = (
  assignments: Array<{ testCaseId: number; rowIndexes?: number[] }> = [{ testCaseId: 5 }],
) => ({
  planKey: 'QAFM-HDFE',
  planEnv: [
    { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
    { key: 'NV_QA_TESTSAURUS_PLAN', value: '1' },
    { key: 'NV_QA_PROJECT_ID', value: '10' },
  ],
  jobs: [{
    name: 'All cases',
    phase: 'P2',
    env: [
      { key: 'NV_SYSTEM_ID', value: 'id' },
      { key: 'NV_QA_TEST_DATA', value: 'all.yaml' },
    ],
    assignments,
  }],
});

const retryPlan = (refs = 'REF-5') => serializeJobPlanDispatchYaml('QAFM-HDFE', {
  id: '10', name: 'QAFM-HDFE', env: [{ key: 'NV_QA_TESTSAURUS_PLAN', value: '1' }],
  branches: [{ branchName: 'main', automationMode: 'api', jobs: [{ name: 'Saved job', phase: 'P2', env: [
    { key: 'NV_SYSTEM_ID', value: 'id' }, { key: 'NV_QA_TEST_DATA', value: 'all.yaml' }, { key: 'NV_QA_TESTSAURUS_REFS', value: refs },
  ] }] }],
}, { requireJobTags: false });
const retryExecution = () => mockExecution({ id: 100, executionIndex: 3, status: 'failed', branch: 'main', commit: 'saved-sha', githubRunId: '555', jobPlanKey: 'QAFM-HDFE', jobPlanYaml: retryPlan() });

const makeRepo = () => {
    const qb = {
      select: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      take: vi.fn().mockReturnThis(),
      getManyAndCount: vi.fn().mockResolvedValue([[], 0]),
      getMany: vi.fn().mockResolvedValue([]),
      getRawOne: vi.fn().mockResolvedValue({ max: '1' }),
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue(undefined),
    };
    return {
      find: vi.fn(),
      findOne: vi.fn(),
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
      save: vi.fn(),
      remove: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      insert: vi.fn(),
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
  delete: vi.fn(),
  insert: vi.fn(),
  createQueryBuilder: vi.fn(() => ({
    select: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getRawOne: vi.fn().mockResolvedValue({ max: '1' }),
  })),
});

describe('deriveOutlineParentStatus', () => {
  const children = (...statuses: TestRunItem['executionStatus'][]) =>
    statuses.map((executionStatus, index) => mockItem({ id: index + 1, executionStatus }));

  it.each([
    [[], 'not_executed'],
    [['not_executed', 'not_executed'], 'not_executed'],
    [['passed', 'not_executed'], 'in_progress'],
    [['in_progress', 'passed'], 'in_progress'],
    [['passed', 'passed'], 'passed'],
    [['failed', 'failed'], 'failed'],
    [['passed', 'failed'], 'completed'],
  ] as Array<[TestRunItem['executionStatus'][], TestRunItem['executionStatus']]>) (
    'derives %s as %s',
    (statuses, expected) => {
      expect(deriveOutlineParentStatus(children(...statuses))).toBe(expected);
    },
  );
});

describe('countExecutableScenarios', () => {
  it('counts regular scenarios and flattened outline rows without counting the parent', () => {
    expect(countExecutableScenarios([
      { content: 'Scenario: regular one' },
      { content: 'Scenario: regular two' },
      {
        content: [
          'Scenario Outline: outline <name>',
          '  Given <name>',
          'Examples:',
          '  | name |',
          '  | Jane |',
          '  | John |',
        ].join('\n'),
      },
    ])).toBe(4);
  });

  it('counts an empty outline as zero executable scenarios', () => {
    expect(countExecutableScenarios([{ content: 'Scenario Outline: empty\n  Given <value>' }])).toBe(0);
  });
});

describe('TestRunsService', () => {
  let reader: TestRunReader;
  let resultsIngestion: GithubResultsIngestion;
  let starter: ExecutionStarter;
  let stopGithubBuild: StopGithubBuildUseCase;
  let rerunGithubBuild: RerunGithubBuildUseCase;
  let dispatchTestRunToGithub: DispatchTestRunToGithubUseCase;
  let updateTestRunAutomationConfiguration: UpdateTestRunAutomationConfigurationUseCase;
  let addAutomationAssignments: AddTestRunAutomationAssignmentsUseCase;
  let removeOutlineExecutionItem: RemoveOutlineExecutionItemUseCase;
  let addOutlineExecutionItem: AddOutlineExecutionItemUseCase;
  let getTestRunExecution: GetTestRunExecutionUseCase;
  let listTestRunExecutions: ListTestRunExecutionsUseCase;
  let removeTestRun: RemoveTestRunUseCase;
  let createTestRun: CreateTestRunUseCase;
  let removeTestRunItem: RemoveTestRunItemUseCase;
  let addTestRunItems: AddTestRunItemsUseCase;
  let updateTestRunItemByTcRefId: UpdateTestRunItemByTcRefIdUseCase;
  let updateTestRunItemInRun: UpdateTestRunItemInRunUseCase;
  let updateTestRunItem: UpdateTestRunItemUseCase;
  let ingest: AutomatedIngest;
  let dispatchPlanner: GithubDispatchPlanner;
  let githubBuilds: GithubBuilds;
  let planning: ExecutionPlanning;
  let manualState: ManualExecutionState;
  let parsers: IngestResultParsers;
  let uploadTestRunArtifact: UploadTestRunArtifactUseCase;
  let listTestRunAutomationBranches: ListTestRunAutomationBranchesUseCase;
  let listTestRunsByTestCase: ListTestRunsByTestCaseUseCase;
  let listTestRunsByProject: ListTestRunsByProjectUseCase;
  let runRepo: ReturnType<typeof makeRepo>;
  let itemRepo: ReturnType<typeof makeRepo>;
  let artifactRepo: ReturnType<typeof makeRepo>;
  let snapshotRepo: ReturnType<typeof makeRepo>;
  let ingestRepo: ReturnType<typeof makeRepo>;
  let testCaseRepo: ReturnType<typeof makeRepo>;
  let testSuiteRepo: ReturnType<typeof makeRepo>;
  let workflowRepo: ReturnType<typeof makeRepo>;
  let executionRepo: ReturnType<typeof makeRepo>;
  let automationConfigRepo: ReturnType<typeof makeRepo>;
  let configuredTestCaseRepo: ReturnType<typeof makeRepo>;
  let em: ReturnType<typeof makeEntityManager>;
  let dataSource: { transaction: vi.Mock };
  let storage: { upload: vi.Mock; delete: vi.Mock; getPresignedUrl: vi.Mock; getObjectStream: vi.Mock; getObjectBuffer: vi.Mock };
  let auditLog: { log: vi.Mock };
  let usersService: { resolveJiraCredentials: vi.Mock; resolveGithubToken: vi.Mock };
  let githubService: { headers: vi.Mock; apiBase: vi.Mock; listBranches: vi.Mock; getWorkflowRun: vi.Mock; getWorkflowRunAttempt: vi.Mock; rerunFailedJobs: vi.Mock; cancelWorkflowRun: vi.Mock };
  let projectRepo: ReturnType<typeof makeRepo>;

  beforeEach(async () => {
    runRepo = makeRepo();
    itemRepo = makeRepo();
    artifactRepo = makeRepo();
    snapshotRepo = makeRepo();
    ingestRepo = makeRepo();
    testCaseRepo = makeRepo();
    testSuiteRepo = makeRepo();
    workflowRepo = makeRepo();
    executionRepo = makeRepo();
    automationConfigRepo = makeRepo();
    configuredTestCaseRepo = makeRepo();
    em = makeEntityManager();
    dataSource = { transaction: vi.fn(async (cb: any) => cb(em)) };
    // Sensible defaults so the execution-scoped read paths work out of the box.
    executionRepo.findOne.mockImplementation(async ({ where }: any = {}) =>
      mockExecution({ id: where?.id ?? 100, testRunId: where?.testRunId ?? 1 }),
    );
    executionRepo.save.mockImplementation(async (execution: any) => ({ id: 100, ...execution }));
    itemRepo.find.mockResolvedValue([]);
    artifactRepo.find.mockResolvedValue([]);
    ingestRepo.find.mockResolvedValue([]);
    automationConfigRepo.findOne.mockResolvedValue({
      testRunId: 1,
      testSuiteWorkflowId: 3,
      branch: 'main',
      commit: null,
      version: 1,
      executionLayout: mockExecutionLayout(),
    });
    configuredTestCaseRepo.find.mockResolvedValue([{ testRunId: 1, testCaseId: 5 }]);
    testCaseRepo.find.mockResolvedValue([{ id: 5, refId: 'TC-101', tags: [] }]);
    storage = { upload: vi.fn(), delete: vi.fn(), getPresignedUrl: vi.fn(), getObjectStream: vi.fn(), getObjectBuffer: vi.fn() };
    auditLog = { log: vi.fn() };
    usersService = { resolveJiraCredentials: vi.fn(), resolveGithubToken: vi.fn() };
    githubService = {
      apiBase: vi.fn().mockReturnValue('https://api.github.com'),
      headers: vi.fn().mockReturnValue({
        Authorization: 'Bearer test-token',
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      }),
      listBranches: vi.fn(),
      getWorkflowRun: vi.fn().mockResolvedValue({ status: 'completed', conclusion: 'failure' }),
      getWorkflowRunAttempt: vi.fn(),
      rerunFailedJobs: vi.fn().mockResolvedValue(undefined),
      cancelWorkflowRun: vi.fn().mockResolvedValue('accepted'),
    };
    projectRepo = makeRepo();
    const { catalog, transactions } = executionCatalogFixture(new Map<any, any>([
      [TestCase, testCaseRepo], [TestSuite, testSuiteRepo], [TestSuiteWorkflow, workflowRepo], [Project, projectRepo],
    ]), dataSource, em);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestRunReader,
        TestRunRemoval,
        GithubResultsIngestion,
        ExecutionStarter,
        StopGithubBuildUseCase,
        RerunGithubBuildUseCase,
        DispatchTestRunToGithubUseCase,
        UpdateTestRunAutomationConfigurationUseCase,
        AddTestRunAutomationAssignmentsUseCase,
        RemoveOutlineExecutionItemUseCase,
        AddOutlineExecutionItemUseCase,
        GetTestRunExecutionUseCase,
        ListTestRunExecutionsUseCase,
        RemoveTestRunUseCase,
        CreateTestRunUseCase,
        RemoveTestRunItemUseCase,
        AddTestRunItemsUseCase,
        UpdateTestRunItemByTcRefIdUseCase,
        UpdateTestRunItemInRunUseCase,
        UpdateTestRunItemUseCase,
        AutomatedIngest,
        GithubDispatchPlanner,
        { provide: TrashScope, useValue: { scopeRemovalsForRun: vi.fn().mockResolvedValue([]) } },
        GithubBuilds,
        ExecutionPlanning,
        ManualExecutionState,
        IngestResultParsers,
        UploadTestRunArtifactUseCase,
        ListTestRunAutomationBranchesUseCase,
        ListTestRunsByTestCaseUseCase,
        ListTestRunsByProjectUseCase,
        { provide: ExecutionCatalogFacade, useValue: catalog },
        { provide: DATABASE_TRANSACTION_SCOPES, useValue: transactions },
        { provide: getRepositoryToken(TestRun), useValue: runRepo },
        { provide: getRepositoryToken(TestRunItem), useValue: itemRepo },
        { provide: getRepositoryToken(TestRunArtifact), useValue: artifactRepo },
        { provide: getRepositoryToken(TestRunSnapshot), useValue: snapshotRepo },
        { provide: getRepositoryToken(TestRunIngest), useValue: ingestRepo },
        { provide: getRepositoryToken(TestCase), useValue: testCaseRepo },
        { provide: getRepositoryToken(TestSuite), useValue: testSuiteRepo },
        { provide: getRepositoryToken(TestSuiteWorkflow), useValue: workflowRepo },
        { provide: getRepositoryToken(TestRunExecution), useValue: executionRepo },
        { provide: getRepositoryToken(TestRunAutomationConfig), useValue: automationConfigRepo },
        { provide: getRepositoryToken(TestRunConfiguredTestCase), useValue: configuredTestCaseRepo },
        { provide: getRepositoryToken(Project), useValue: projectRepo },
        { provide: DataSource, useValue: dataSource },
        { provide: StorageService, useValue: storage },
        { provide: IdentityAuditFacade, useValue: auditLog },
        { provide: IdentityFacade, useValue: usersService },
        { provide: GithubWorkflowClient, useValue: githubService },
        { provide: CatalogDiscoveryFacade, useValue: githubService },
      ],
    }).compile();

    reader = module.get<TestRunReader>(TestRunReader);
    resultsIngestion = module.get<GithubResultsIngestion>(GithubResultsIngestion);
    starter = module.get<ExecutionStarter>(ExecutionStarter);
    stopGithubBuild = module.get<StopGithubBuildUseCase>(StopGithubBuildUseCase);
    rerunGithubBuild = module.get<RerunGithubBuildUseCase>(RerunGithubBuildUseCase);
    dispatchTestRunToGithub = module.get<DispatchTestRunToGithubUseCase>(DispatchTestRunToGithubUseCase);
    updateTestRunAutomationConfiguration = module.get<UpdateTestRunAutomationConfigurationUseCase>(UpdateTestRunAutomationConfigurationUseCase);
    addAutomationAssignments = module.get<AddTestRunAutomationAssignmentsUseCase>(AddTestRunAutomationAssignmentsUseCase);
    removeOutlineExecutionItem = module.get<RemoveOutlineExecutionItemUseCase>(RemoveOutlineExecutionItemUseCase);
    addOutlineExecutionItem = module.get<AddOutlineExecutionItemUseCase>(AddOutlineExecutionItemUseCase);
    getTestRunExecution = module.get<GetTestRunExecutionUseCase>(GetTestRunExecutionUseCase);
    listTestRunExecutions = module.get<ListTestRunExecutionsUseCase>(ListTestRunExecutionsUseCase);
    removeTestRun = module.get<RemoveTestRunUseCase>(RemoveTestRunUseCase);
    createTestRun = module.get<CreateTestRunUseCase>(CreateTestRunUseCase);
    removeTestRunItem = module.get<RemoveTestRunItemUseCase>(RemoveTestRunItemUseCase);
    addTestRunItems = module.get<AddTestRunItemsUseCase>(AddTestRunItemsUseCase);
    updateTestRunItemByTcRefId = module.get<UpdateTestRunItemByTcRefIdUseCase>(UpdateTestRunItemByTcRefIdUseCase);
    updateTestRunItemInRun = module.get<UpdateTestRunItemInRunUseCase>(UpdateTestRunItemInRunUseCase);
    updateTestRunItem = module.get<UpdateTestRunItemUseCase>(UpdateTestRunItemUseCase);
    ingest = module.get<AutomatedIngest>(AutomatedIngest);
    dispatchPlanner = module.get<GithubDispatchPlanner>(GithubDispatchPlanner);
    githubBuilds = module.get<GithubBuilds>(GithubBuilds);
    planning = module.get<ExecutionPlanning>(ExecutionPlanning);
    manualState = module.get<ManualExecutionState>(ManualExecutionState);
    parsers = module.get<IngestResultParsers>(IngestResultParsers);
    uploadTestRunArtifact = module.get<UploadTestRunArtifactUseCase>(UploadTestRunArtifactUseCase);
    listTestRunAutomationBranches = module.get<ListTestRunAutomationBranchesUseCase>(ListTestRunAutomationBranchesUseCase);
    listTestRunsByTestCase = module.get<ListTestRunsByTestCaseUseCase>(ListTestRunsByTestCaseUseCase);
    listTestRunsByProject = module.get<ListTestRunsByProjectUseCase>(ListTestRunsByProjectUseCase);
  });

  it('keeps embedded-step statuses and attachments when accepting a cumulative ZIP ingest', async () => {
    const item = mockItem({ snapshotStepsList: [{ index: 0, text: 'When call("Save form")' }] } as any);
    const run = mockRun({ executionMode: 'automated', items: [item] });
    vi.spyOn(reader, 'findOne').mockResolvedValue(run);
    vi.spyOn(ingest as any, 'finalizeGithubResults').mockResolvedValue({
      run,
      prepared: { idempotencyKey: 'zip-ingest', execution: retryExecution(), existingRun: undefined },
    });
    testCaseRepo.find.mockResolvedValue([{ title: 'Save form', content: 'Scenario: Save form\n  Given I submit the form' }]);
    const attach = vi.spyOn(ingest as any, 'attachAllureArtifactsToRun').mockResolvedValue(undefined);
    ingestRepo.save.mockImplementation(async (value: any) => ({ id: 42, ...value }));
    const zip = new JSZip();
    zip.file('junit.xml', '<testsuite><testcase name="Embedded" tcRefId="@REF-5"/></testsuite>');
    zip.file('embedded-result.json', JSON.stringify({ uuid: 'embedded', name: 'Embedded', status: 'passed',
      labels: [{ name: 'testsaurus.ref', value: '@REF-5' }],
      steps: [{ name: 'Given I submit the form', status: 'passed' }],
    }));
    await resultsIngestion.ingestGithubJunitFile({
      runId: 1, executionId: 100, githubRunAttempt: 2, githubRunId: '555',
    }, {
      originalname: 'reports.zip', mimetype: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }),
    } as Express.Multer.File);
    expect(attach).toHaveBeenCalled();
  });

  describe('findByProject()', () => {
    it('returns runs ordered by createdAt DESC with execution summary and without item blobs', async () => {
      const qb = runRepo.createQueryBuilder();
      const run = mockRun({ currentExecutionId: 100 });
      qb.getManyAndCount.mockResolvedValue([[run], 1]);
      itemRepo.find.mockResolvedValue([
        mockItem({ testRunExecutionId: 100, executionStatus: 'passed', parentOutlineId: null, tcRefId: 'REF-1' }),
        mockItem({ testRunExecutionId: 100, executionStatus: 'failed', parentOutlineId: null, tcRefId: 'REF-2' }),
        // Outline parent should be excluded from counts
        mockItem({ testRunExecutionId: 100, executionStatus: 'in_progress', parentOutlineId: null, tcRefId: null }),
      ]);

      const result = await listTestRunsByProject.execute({ projectId: 10 });

      expect(runRepo.createQueryBuilder).toHaveBeenCalledWith('run');
      expect(result.data).toHaveLength(1);
      expect(result.data[0].items).toEqual([]);
      expect(result.data[0].currentExecution?.summary).toEqual({
        total: 2,
        executed: 2,
        byExecutionStatus: { passed: 1, failed: 1 },
      });
      expect(result.data[0].summary).toEqual({
        total: 2,
        executed: 2,
        byExecutionStatus: { passed: 1, failed: 1 },
      });
      expect(result.meta.total).toBe(1);
      expect(qb.andWhere.mock.calls.some((call: unknown[]) => String(call[0]).includes('project_dashboard_automation_test_runs'))).toBe(false);
      expect(qb.orderBy).toHaveBeenCalledWith('run.createdAt', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('run.id', 'DESC');
    });

    it('lists every measured run on its own page and pages the rest separately', async () => {
      const qb = runRepo.createQueryBuilder();
      qb.getManyAndCount.mockResolvedValue([[mockRun({ id: 4, name: 'Old measured' })], 1]);

      await listTestRunsByProject.execute({ projectId: 10, query: { membership: 'measured', page: 3, limit: 20, q: 'old', status: 'failed', executionMode: 'automated' } });

      expect(qb.andWhere).toHaveBeenCalledWith('run.name ILIKE :q', { q: '%old%' });
      expect(qb.andWhere).toHaveBeenCalledWith('run.status = :status', { status: 'failed' });
      expect(qb.andWhere).toHaveBeenCalledWith('run.executionMode = :executionMode', { executionMode: 'automated' });
      expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('EXISTS'));
      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(50);

      qb.andWhere.mockClear();
      qb.skip.mockClear();
      qb.take.mockClear();
      await listTestRunsByProject.execute({ projectId: 10, query: { membership: 'other', page: 2, limit: 20, q: 'old', status: 'failed', executionMode: 'automated' } });
      expect(qb.andWhere).toHaveBeenCalledWith('run.name ILIKE :q', { q: '%old%' });
      expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('NOT EXISTS'));
      expect(qb.skip).toHaveBeenCalledWith(20);
      expect(qb.take).toHaveBeenCalledWith(20);
    });
  });

  describe('findByTestCase()', () => {
    it('returns a Scenario Outline once by selecting its structural parent', async () => {
      const qb = itemRepo.createQueryBuilder();
      qb.getMany.mockResolvedValue([
        mockItem({
          id: 56,
          testCaseId: 31029,
          parentOutlineId: null,
          tcRefId: null,
          executionStatus: 'completed',
          testRun: mockRun({ id: 56, name: 'Outline run' }),
        }),
      ]);

      const result = await listTestRunsByTestCase.execute({ testCaseId: 31029 });

      expect(qb.andWhere).toHaveBeenCalledWith('item.parentOutlineId IS NULL');
      expect(result).toEqual([expect.objectContaining({ id: 56, executionStatus: 'completed' })]);
    });
  });

  describe('findOne()', () => {
    it('returns the run with the current execution and its items', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      itemRepo.find.mockResolvedValue([mockItem()]);

      const result = await reader.findOne(1);

      expect(result.items).toEqual([expect.objectContaining(mockItem())]);
      expect(result.currentExecution?.id).toBe(100);
      expect(itemRepo.find).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunExecutionId: 100 },
      }));
    });

    it('loads a specific execution when executionId is passed', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findOne.mockResolvedValue(mockExecution({ id: 90, executionIndex: 1, status: 'failed' }));
      itemRepo.find.mockResolvedValue([mockItem({ id: 7, testRunExecutionId: 90 })]);

      const result = await reader.findOne(1, 90);

      expect(executionRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 90, testRunId: 1 },
      }));
      expect(result.items).toEqual([expect.objectContaining(mockItem({ id: 7, testRunExecutionId: 90 }))]);
      expect(result.currentExecution?.id).toBe(90);
    });

    it('skips loading execution items when includeItems is false', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());

      const result = await reader.findOne(1, undefined, { includeItems: false });

      expect(result.items).toEqual([]);
      expect(result.currentExecution?.id).toBe(100);
      expect(itemRepo.find).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when not found', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(reader.findOne(999)).rejects.toThrow(NotFoundException);
    });
  });

  describe('resolveExecutableItemByTcRefId()', () => {
    it('normalizes @ and resolves only within the requested run and execution', async () => {
      const child = mockItem({ parentOutlineId: 10, outlineIdx: 2, tcRefId: 'POC-10#2' });
      itemRepo.findOne.mockResolvedValue(child);

      const result = await manualState.resolveExecutableItemByTcRefId(1, 100, '@POC-10#2');

      expect(result).toBe(child);
      expect(itemRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunId: 1, testRunExecutionId: 100, tcRefId: 'POC-10#2' },
      }));
    });

    it('returns 404 instead of falling back to currentExecution or testCaseId', async () => {
      itemRepo.findOne.mockResolvedValue(null);

      await expect(manualState.resolveExecutableItemByTcRefId(1, 101, 'POC-10#2'))
        .rejects.toThrow(NotFoundException);
    });

    it('rejects malformed row references before querying', async () => {
      await expect(manualState.resolveExecutableItemByTcRefId(1, 100, 'POC-10#bad'))
        .rejects.toThrow(BadRequestException);
      expect(itemRepo.findOne).not.toHaveBeenCalled();
    });
  });

  describe('create()', () => {
    it('throws BadRequestException when testCaseIds is empty', async () => {
      await expect(createTestRun.execute({ projectId: 10, dto: { name: 'Run', testCaseIds: [] } as any, actor: { id: null, sub: null } })).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException when any testCaseId is invalid', async () => {
      testCaseRepo.find.mockResolvedValue([{ id: 1 }]);

      await expect(createTestRun.execute({ projectId: 10, dto: { name: 'Run', testCaseIds: [1, 999] } as any, actor: { id: null, sub: null } })).rejects.toThrow(NotFoundException);
    });

    it('creates run with items in not_executed status', async () => {
      testCaseRepo.find.mockResolvedValue([
        {
          id: 1,
          title: 'TC 1',
          content: 'Scenario: A\n  Given x',
          tags: [],
          folderId: 10,
          folder: { background: null, parent: { background: 'Background:\n  Given execution background', parent: null } },
        },
        { id: 2, title: 'TC 2', content: 'Scenario: B\n  Given y', tags: [], folderId: 10 },
      ]);
      em.save.mockImplementation(async (value: any) => {
        if (Array.isArray(value)) return value.map((entry, idx) => ({ id: idx + 1, ...entry }));
        if (value?.executionIndex === 1) return { id: 100, ...value };
        return { id: 1, ...value };
      });
      runRepo.findOne.mockResolvedValue(mockRun({ items: [mockItem(), mockItem({ id: 2 })] }));

      const result = await createTestRun.execute({ projectId: 10, dto: { name: 'Run', testCaseIds: [1, 2] } as any, actor: { id: null, sub: null } });

      expect(dataSource.transaction).toHaveBeenCalled();
      expect(result.items).toBeDefined();
    });

    it('uses a transaction so failed item expansion rolls back run creation', async () => {
      testCaseRepo.find.mockResolvedValue([{
        id: 1,
        title: 'Bad outline',
        content: [
          'Scenario Outline: Verify a check',
          '  Given I verify <check>',
          '  Examples:',
          '    | other |',
          '    | yes   |',
        ].join('\n'),
        tags: [],
        folderId: 10,
      }]);

      await expect(createTestRun.execute({ projectId: 10, dto: {
        name: 'Run',
        testCaseIds: [1],
        outlineSelections: [{ testCaseId: 1, rowIndexes: [0] }],
      } as any, actor: { id: null, sub: null } })).rejects.toThrow(BadRequestException);

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('requires execution layout for automated runs', async () => {
      testCaseRepo.find.mockResolvedValue([{ id: 1, title: 'TC 1', content: 'Feature: A', tags: [], folderId: 10 }]);

      await expect(createTestRun.execute({ projectId: 10, dto: {
        name: 'Automated run',
        testCaseIds: [1],
        executionMode: 'automated',
      } as any, actor: { id: null, sub: null } })).rejects.toThrow('Execution layout is required');
    });

    it('creates only the selected Scenario Outline children', async () => {
      testCaseRepo.find.mockResolvedValue([{
        id: 1,
        refId: 'POC-16',
        title: 'Login by role',
        content: `Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |\n    | owner |`,
        tags: [],
        folderId: 10,
      }]);
      em.save.mockImplementation(async (value: any) => {
        if (Array.isArray(value)) {
          return value.map((entry, idx) => ({ id: 30 + idx, ...entry }));
        }
        if (value?.executionIndex === 1) return { id: 100, ...value };
        return { id: 1, ...value };
      });
      runRepo.findOne.mockResolvedValue(mockRun({ items: [] }));

      await createTestRun.execute({ projectId: 10, dto: {
        name: 'Outline subset',
        testCaseIds: [1],
        executionMode: 'automated',
        outlineSelections: [{ testCaseId: 1, rowIndexes: [0, 2] }],
        executionLayout: {
          planKey: 'run-plan',
          planEnv: [
            { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
            { key: 'NV_QA_TESTSAURUS_PLAN', value: '1' },
            { key: 'NV_QA_PROJECT_ID', value: '10' },
          ],
          jobs: [{
            name: 'All cases',
            phase: 'P2',
            env: [
              { key: 'NV_SYSTEM_ID', value: 'id' },
              { key: 'NV_QA_TEST_DATA', value: 'all.yaml' },
            ],
            assignments: [{ testCaseId: 1, rowIndexes: [0, 2] }],
          }],
        },
      } as any, actor: { id: null, sub: null } });

      const childSave = em.save.mock.calls.find(([value]) => Array.isArray(value) && value.some((item: any) => item.tcRefId));
      expect(childSave?.[0]).toHaveLength(2);
      expect(childSave?.[0].map((item: any) => item.tcRefId)).toEqual(['POC-16#0', 'POC-16#2']);
    });

    it('counts all selected cases with invalid Gherkin in one message', async () => {
      testCaseRepo.find.mockResolvedValue([
        {
          id: 1,
          title: 'Bad A',
          content: [
            'Scenario Outline: Verify a check',
            '  Given I verify <check>',
            '  Examples:',
            '    | other |',
            '    | yes   |',
          ].join('\n'),
          tags: [],
          folderId: 10,
        },
        {
          id: 2,
          title: 'Bad B',
          content: [
            'Scenario Outline: Verify b',
            '  Given I verify <b>',
            '  Examples:',
            '    | other |',
            '    | yes   |',
          ].join('\n'),
          tags: [],
          folderId: 10,
        },
        { id: 3, title: 'Good', content: 'Scenario: ok\n  Given x', tags: [], folderId: 10 },
      ]);

      await expect(
        createTestRun.execute({ projectId: 10, dto: { name: 'Run', testCaseIds: [1, 2, 3] } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(/2 selected test cases have invalid Gherkin/);
    });

    it('rejects an unavailable Scenario Outline row during creation', async () => {
      testCaseRepo.find.mockResolvedValue([{
        id: 1,
        refId: 'POC-16',
        title: 'Login by role',
        content: `Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |`,
      }]);

      await expect(createTestRun.execute({ projectId: 10, dto: {
        name: 'Invalid outline subset',
        testCaseIds: [1],
        outlineSelections: [{ testCaseId: 1, rowIndexes: [4] }],
      } as any, actor: { id: null, sub: null } })).rejects.toThrow('Examples rows not found');
    });

    it('returns BadRequestException when outline expansion fails during selection validation', async () => {
      testCaseRepo.find.mockResolvedValue([{
        id: 1,
        refId: 'POC-1',
        title: 'Verify a check',
        content: [
          'Scenario Outline: Verify a check',
          '  Given I verify <check>',
          '  Examples:',
          '    | other |',
          '    | yes   |',
        ].join('\n'),
        tags: [],
        folderId: 10,
      }]);

      await expect(createTestRun.execute({ projectId: 10, dto: {
        name: 'Broken outline',
        testCaseIds: [1],
        outlineSelections: [{ testCaseId: 1, rowIndexes: [0] }],
      } as any, actor: { id: null, sub: null } })).rejects.toThrow(BadRequestException);
    });
  });

  describe('updateItem()', () => {
    it('updates execution status, assignedTo, notes, stepStatuses', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'failed' })]);

      const result = await updateTestRunItem.execute({ id: 1, dto: { executionStatus: 'failed' } as any, actor: { id: null, sub: null } });

      expect(itemRepo.save).toHaveBeenCalled();
      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });

    it('rejects result edits on an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', status: 'in_progress' } as any));

      await expect(
        updateTestRunItem.execute({ id: 1, dto: { executionStatus: 'passed' } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        updateTestRunItem.execute({ id: 1, dto: { stepStatuses: [{ index: 0, status: 'passed' }] } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(ForbiddenException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('allows an API-key caller to write result fields on an automated child', async () => {
      const child = mockItem({
        id: 11,
        parentOutlineId: 10,
        outlineIdx: 2,
        tcRefId: 'LOGIN#2',
        testCase: { projectId: 10 } as any,
      });
      const parent = mockItem({ id: 10, parentOutlineId: null, tcRefId: null });
      itemRepo.findOne.mockResolvedValueOnce(child).mockResolvedValueOnce(parent);
      itemRepo.find.mockResolvedValueOnce([child]).mockResolvedValueOnce([parent, child]);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', status: 'in_progress' } as any));

      const result = await updateTestRunItem.execute({ id: 11, dto: { executionStatus: 'passed', stepStatuses: [{ index: 0, status: 'passed' }] }, actor: { id: 7, sub: null }, auth: { isApiKey: true } });

      expect(result.executionStatus).toBe('passed');
      expect(result.stepStatuses).toEqual([{ index: 0, status: 'passed' }]);
      expect(parent.executionStatus).toBe('passed');
    });

    it('normalizes legacy JSON-string step statuses to arrays when updating an item', async () => {
      const item = mockItem({ testCase: { projectId: 10 } as any });
      itemRepo.findOne.mockResolvedValue(item);
      itemRepo.find.mockResolvedValue([item]);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'in_progress' } as any));

      const result = await updateTestRunItem.execute({ id: item.id, dto: { stepStatuses: JSON.stringify([{ index: 0, status: 'passed' }]) }, actor: { id: null, sub: null } });

      expect(result.stepStatuses).toEqual([{ index: 0, status: 'passed' }]);
      expect(itemRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        stepStatuses: [{ index: 0, status: 'passed' }],
      }));
    });

    it('rejects an API-key result write to an automated structural parent', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({
        id: 10,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotSteps: { rawContent: 'Scenario Outline: login' },
      }));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));

      await expect(updateTestRunItem.execute({ id: 10, dto: { executionStatus: 'passed' }, actor: { id: 7, sub: null }, auth: { isApiKey: true } })).rejects.toThrow('only allowed for selected outline child items');

      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('still allows notes and assignee edits on an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', status: 'in_progress' } as any));
      itemRepo.find.mockResolvedValue([mockItem()]);

      const result = await updateTestRunItem.execute({ id: 1, dto: { notes: 'flaky on staging', assignedTo: 'qa@example.com' } as any, actor: { id: null, sub: null } });

      expect(result.notes).toBe('flaky on staging');
      expect(result.assignedTo).toBe('qa@example.com');
    });

    it('rejects result edits on a historical execution of an automated run', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testRunExecutionId: 99, testCase: { projectId: 10 } as any }));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', currentExecutionId: 100 } as any));

      await expect(
        updateTestRunItemInRun.execute({ testRunId: 1, itemId: 1, dto: { executionStatus: 'passed' } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('resolves a live report by explicit run, execution, and normalized row reference', async () => {
      const child = mockItem({
        id: 11,
        parentOutlineId: 10,
        outlineIdx: 2,
        tcRefId: 'LOGIN#2',
        testCase: { projectId: 10 } as any,
      });
      const parent = mockItem({ id: 10, parentOutlineId: null, tcRefId: null });
      itemRepo.findOne.mockResolvedValueOnce(child).mockResolvedValueOnce(parent);
      itemRepo.find.mockResolvedValueOnce([child]).mockResolvedValueOnce([parent, child]);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));

      await updateTestRunItemByTcRefId.execute({ testRunId: 1, executionId: 100, tcRefId: '@LOGIN#2', dto: { executionStatus: 'passed' }, actor: { id: 7, sub: null }, auth: { isApiKey: true } });

      expect(itemRepo.findOne).toHaveBeenNthCalledWith(1, expect.objectContaining({
        where: { testRunId: 1, testRunExecutionId: 100, tcRefId: 'LOGIN#2' },
      }));
    });

    it('throws NotFoundException when item not found', async () => {
      itemRepo.findOne.mockResolvedValue(null);

      await expect(updateTestRunItem.execute({ id: 999, dto: { executionStatus: 'passed' } as any, actor: { id: null, sub: null } })).rejects.toThrow(NotFoundException);
    });

    it('logs audit entry when changes are made', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'not_started' } as any));
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'failed' })]);

      await updateTestRunItem.execute({ id: 1, dto: { executionStatus: 'failed' } as any, actor: { id: 5, sub: null } });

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

      await updateTestRunItem.execute({ id: 1, dto: { executionStatus: 'passed' } as any, actor: { id: null, sub: null } });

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

      await updateTestRunItem.execute({ id: 1, dto: { executionStatus: 'failed' } as any, actor: { id: null, sub: null } });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });

    it('keeps manual run status stable for non-execution updates', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ executionStatus: 'passed', testCase: { projectId: 10 } as any }));
      itemRepo.save.mockImplementation((i) => Promise.resolve(i));
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual', status: 'completed' } as any));
      itemRepo.find.mockResolvedValue([
        mockItem({ id: 1, executionStatus: 'passed' }),
      ]);

      await updateTestRunItem.execute({ id: 1, dto: { notes: 'updated' } as any, actor: { id: null, sub: null } });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'completed' }));
    });

    it('rejects invalid stepStatuses payload', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));

      await expect(
        updateTestRunItem.execute({ id: 1, dto: { stepStatuses: '{invalid' } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(BadRequestException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('rejects stepStatuses with invalid shape', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem({ testCase: { projectId: 10 } as any }));

      await expect(
        updateTestRunItem.execute({ id: 1, dto: { stepStatuses: JSON.stringify([{ index: '0', status: 'passed' }]) } as any, actor: { id: null, sub: null } }),
      ).rejects.toThrow(BadRequestException);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('applies a parent status update to every flattened outline child', async () => {
      const parent = mockItem({
        id: 10,
        parentOutlineId: null,
        tcRefId: null,
        snapshotSteps: { rawContent: 'Scenario Outline: feed\nGiven <food>\nExamples:\n| food |\n| apple |' },
        testCase: { projectId: 10 } as any,
      });
      const children = [
        mockItem({ id: 11, parentOutlineId: 10, outlineIdx: 0, tcRefId: 'FEED#0' }),
        mockItem({ id: 12, parentOutlineId: 10, outlineIdx: 1, tcRefId: 'FEED#1' }),
      ];
      itemRepo.findOne.mockResolvedValue(parent);
      itemRepo.find.mockResolvedValueOnce(children).mockResolvedValueOnce([parent, ...children]);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual' }));
      executionRepo.findOne.mockResolvedValue(mockExecution());

      const result = await updateTestRunItem.execute({ id: 10, dto: { executionStatus: 'failed' }, actor: { id: null, sub: null } });

      expect(result.executionStatus).toBe('failed');
      expect(children.map((child) => child.executionStatus)).toEqual(['failed', 'failed']);
      expect(itemRepo.save).toHaveBeenCalledWith(children);
    });

    it('rejects executing an empty outline parent', async () => {
      const parent = mockItem({
        id: 10,
        parentOutlineId: null,
        tcRefId: null,
        snapshotSteps: { rawContent: 'Scenario Outline: feed\nGiven <food>' },
      });
      itemRepo.findOne.mockResolvedValue(parent);
      itemRepo.find.mockResolvedValue([]);

      await expect(
        updateTestRunItem.execute({ id: 10, dto: { executionStatus: 'passed' }, actor: { id: null, sub: null } }),
      ).rejects.toThrow('empty Scenario Outline parent');
    });

    it('derives the parent status after updating a flattened child', async () => {
      const child = mockItem({
        id: 11,
        parentOutlineId: 10,
        outlineIdx: 0,
        tcRefId: 'FEED#0',
        testCase: { projectId: 10 } as any,
      });
      const sibling = mockItem({
        id: 12,
        parentOutlineId: 10,
        outlineIdx: 1,
        tcRefId: 'FEED#1',
        executionStatus: 'not_executed',
      });
      const parent = mockItem({ id: 10, parentOutlineId: null, tcRefId: null });
      itemRepo.findOne
        .mockResolvedValueOnce(child)
        .mockResolvedValueOnce(parent);
      itemRepo.find
        .mockResolvedValueOnce([child, sibling])
        .mockResolvedValueOnce([parent, child, sibling]);
      itemRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'manual' }));
      executionRepo.findOne.mockResolvedValue(mockExecution());

      await updateTestRunItem.execute({ id: 11, dto: { executionStatus: 'passed' }, actor: { id: null, sub: null } });

      expect(parent.executionStatus).toBe('in_progress');
      expect(itemRepo.save).toHaveBeenCalledWith(parent);
    });
  });

  describe('computeExecutionSummary()', () => {
    it('counts flattened outline children and excludes their structural parent', () => {
      const parent = mockItem({
        id: 10,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        executionStatus: 'completed',
        snapshotSteps: { rawContent: 'Scenario Outline: feed' },
      });
      const items = [
        parent,
        mockItem({ id: 11, parentOutlineId: 10, outlineIdx: 0, tcRefId: 'FEED#0', executionStatus: 'passed' }),
        mockItem({ id: 12, parentOutlineId: 10, outlineIdx: 1, tcRefId: 'FEED#1', executionStatus: 'failed' }),
        mockItem({ id: 13, parentOutlineId: null, outlineIdx: null, tcRefId: 'LOGIN', executionStatus: 'passed' }),
      ];

      const summary = (reader as any).computeExecutionSummary(items);

      expect(summary.total).toBe(3);
      expect(summary.executed).toBe(3);
      expect(summary.byExecutionStatus).toEqual({ passed: 2, failed: 1 });
    });

    it('counts an empty retained outline parent as zero', () => {
      const summary = (reader as any).computeExecutionSummary([
        mockItem({
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotSteps: { rawContent: 'Scenario Outline: feed' },
        }),
      ]);

      expect(summary).toEqual({ total: 0, executed: 0, byExecutionStatus: {} });
    });

    it('still treats a regular scenario as a single entry', () => {
      const items = [mockItem({ tcRefId: 'LOGIN', executionStatus: 'passed' })];
      const summary = (reader as any).computeExecutionSummary(items);
      expect(summary.total).toBe(1);
      expect(summary.byExecutionStatus).toEqual({ passed: 1 });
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

      await removeTestRun.execute({ id: 1, actor: { id: null, sub: null } });

      expect(storage.delete).toHaveBeenCalledWith('current-exec-key');
      expect(storage.delete).toHaveBeenCalledWith('old-exec-key');
      expect(runRepo.remove).toHaveBeenCalled();
    });

    it('throws NotFoundException when run not found', async () => {
      runRepo.findOne.mockResolvedValue(null);

      await expect(removeTestRun.execute({ id: 999, actor: { id: null, sub: null } })).rejects.toThrow(NotFoundException);
    });
  });

  describe('automation configuration', () => {
    const beforeConfiguration = {
      testRunId: 1,
      version: 1,
      name: 'Run',
      description: null,
      testSuiteId: 2,
      testSuiteName: 'Regression',
      testSuiteWorkflowId: 3,
      workflow: { id: 3, name: 'Old workflow' },
      availableWorkflows: [],
      branch: 'main',
      commit: null,
      testCaseIds: [5],
      testCaseCount: 1,
      updatedAt: FIXED_DATE,
    } as any;

    it('updates only future automation settings and increments their version', async () => {
      const run = mockRun({ executionMode: 'automated', testSuiteId: 2 });
      const afterConfiguration = {
        ...beforeConfiguration,
        version: 2,
        name: 'Nightly regression',
        description: 'Runs on release candidates',
        testSuiteWorkflowId: 4,
        branch: 'release/next',
        commit: 'abc123',
        testCaseIds: [6, 7],
        testCaseCount: 2,
      };
      runRepo.findOne.mockResolvedValue(run);
      vi.spyOn(planning, 'getAutomationConfiguration')
        .mockResolvedValueOnce(beforeConfiguration)
        .mockResolvedValueOnce(afterConfiguration);
      vi.spyOn(ingest as any, 'synchronizePristineAutomatedExecution').mockResolvedValue(undefined);
      em.findOne.mockImplementation(async (entity: any) => {
        if (entity === TestRun) return run;
        if (entity === TestRunAutomationConfig) {
          return {
            testRunId: 1,
            version: 1,
            executionLayout: mockExecutionLayout([{ testCaseId: 5 }]),
            outlineSelections: [],
          };
        }
        if (entity === TestSuiteWorkflow) {
          return { id: 4, suiteId: 2, githubRepoName: 'automation', workflowFile: '.github/workflows/e2e.yml' };
        }
        return null;
      });
      em.find.mockResolvedValue([
        {
          id: 6,
          projectId: 10,
          isEmbedded: false,
          folder: { testSuiteId: 2 },
          content: `Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |`,
        },
        { id: 7, projectId: 10, isEmbedded: false, folder: { testSuiteId: 2 } },
      ]);

      const result = await updateTestRunAutomationConfiguration.execute({ id: 1, dto: {
        expectedVersion: 1,
        name: ' Nightly regression ',
        description: ' Runs on release candidates ',
        testSuiteWorkflowId: 4,
        branch: ' release/next ',
        commit: ' abc123 ',
        testCaseIds: [6, 7, 7],
        outlineSelections: [{ testCaseId: 6, rowIndexes: [1] }],
        executionLayout: mockExecutionLayout([
          { testCaseId: 6, rowIndexes: [1] },
          { testCaseId: 7 },
        ]),
      } });

      expect(result).toBe(afterConfiguration);
      expect(em.update).toHaveBeenCalledWith(TestRun, 1, {
        name: 'Nightly regression',
        description: 'Runs on release candidates',
      });
      expect(em.update).toHaveBeenCalledWith(TestRunAutomationConfig, { testRunId: 1 }, expect.objectContaining({
        testSuiteWorkflowId: 4,
        branch: 'release/next',
        commit: 'abc123',
        version: 2,
        outlineSelections: [{ testCaseId: 6, rowIndexes: [1] }],
      }));
      expect(em.insert).toHaveBeenCalledWith(TestRunConfiguredTestCase, [
        { testRunId: 1, testCaseId: 6 },
        { testRunId: 1, testCaseId: 7 },
      ]);
      expect((ingest as any).synchronizePristineAutomatedExecution).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        expect.anything(),
        expect.objectContaining({ addedTestCaseIds: [6, 7], removedTestCaseIds: [5] }),
      );
    });

    it('reports the folder of every configured case', async () => {
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', testSuiteId: 2 }));
      testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10, name: 'Regression' } as any);
      workflowRepo.find.mockResolvedValue([]);
      configuredTestCaseRepo.find.mockResolvedValue([{ testRunId: 1, testCaseId: 5 }, { testRunId: 1, testCaseId: 6 }]);
      testCaseRepo.find.mockResolvedValue([
        { id: 5, refId: 'TC-5', content: 'Scenario: five', folderId: 11, tags: [] },
        { id: 6, refId: 'TC-6', content: 'Scenario: six', folderId: null, tags: [] },
      ]);

      const configuration = await planning.getAutomationConfiguration(1);

      expect(configuration.testCaseFolderIds).toEqual({ 5: 11, 6: null });
    });

    it('rejects a stale configuration version without writing', async () => {
      const run = mockRun({ executionMode: 'automated', testSuiteId: 2 });
      runRepo.findOne.mockResolvedValue(run);
      vi.spyOn(planning, 'getAutomationConfiguration').mockResolvedValue(beforeConfiguration);
      em.findOne.mockImplementation(async (entity: any) => {
        if (entity === TestRun) return run;
        if (entity === TestRunAutomationConfig) return { testRunId: 1, version: 2 };
        return null;
      });

      await expect(updateTestRunAutomationConfiguration.execute({ id: 1, dto: {
        expectedVersion: 1,
        name: 'Run',
        description: null,
        testSuiteWorkflowId: 3,
        branch: 'main',
        commit: null,
        testCaseIds: [5],
      } })).rejects.toThrow(ConflictException);

      expect(em.update).not.toHaveBeenCalled();
      expect(em.delete).not.toHaveBeenCalled();
      expect(em.insert).not.toHaveBeenCalled();
    });

    it('loads branch suggestions with the selected workflow repository', async () => {
      runRepo.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', testSuiteId: 2 }));
      workflowRepo.findOne.mockResolvedValue({ id: 4, suiteId: 2, githubRepoName: 'automation' });
      githubService.listBranches.mockResolvedValue([{ name: 'main' }, { name: 'release/next' }]);

      const result = await listTestRunAutomationBranches.execute({ id: 1, workflowId: 4, userId: 99 });

      expect(githubService.listBranches).toHaveBeenCalledWith(10, 'automation', 99);
      expect(result).toEqual([{ name: 'main' }, { name: 'release/next' }]);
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

      await expect(uploadTestRunArtifact.execute({ itemId: 1, file, key: 'some-key.html' })).rejects.toThrow(BadRequestException);

      expect(storage.upload).not.toHaveBeenCalled();
      expect(artifactRepo.save).not.toHaveBeenCalled();
    });

    it('accepts a PNG file and saves it with the declared mimetype', async () => {
      itemRepo.findOne.mockResolvedValue(mockItem());
      artifactRepo.save.mockImplementation(async (a: any) => ({ id: 1, ...a }));
      const file = makeFile();

      const result = await uploadTestRunArtifact.execute({ itemId: 1, file, key: 'some-key.png' });

      expect(storage.upload).toHaveBeenCalledWith(file.buffer, 'some-key.png', 'image/png');
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'image/png' }));
      expect(result.mimeType).toBe('image/png');
    });
  });

  describe('GitHub dispatch', () => {
    describe('cases deleted while a build is being prepared', () => {
      const captured = {
        testCaseIds: [5, 6], outlineSelections: [], branch: 'main', commit: null, configurationVersion: 1,
        workflowId: 3, workflowName: 'wf', repoOwner: 'o', repoName: 'r', workflowPath: '.github/w.yml',
      } as any;

      it('stops an automated dispatch rather than silently running a smaller suite', async () => {
        const run = triggeredRun({
          id: 1, executionMode: 'automated', projectId: 10, testSuiteId: 2,
          items: [dispatchMockItem({ id: 10, testCaseId: 5 })],
        } as any);
        mockDispatchFreezeTransaction(run);
        // Case 6 moved to Trash after the scope was captured, so only 5 is found.
        em.find.mockImplementation(async (entity: any) =>
          entity === TestCase ? [{ id: 5, refId: 'TC-5', title: 't', content: '', tags: [], folderId: null, projectId: 10 }] : [],
        );

        await expect(starter.startNewExecution(1, { id: 7, sub: null }, { automationContext: captured }))
          .rejects.toMatchObject({ response: { code: 'TEST_CASES_UNAVAILABLE', testCaseIds: [6] } });
        expect(em.save).not.toHaveBeenCalled();
      });

      it('refuses a new manual execution when every source case is in Trash', async () => {
        const run = triggeredRun({
          id: 1, executionMode: 'manual', projectId: 10,
          items: [dispatchMockItem({ id: 10, testCaseId: 5 })],
        } as any);
        em.findOne.mockImplementation(async (entity: any) => (entity === TestRun ? mockRun({ ...run, executionMode: 'manual' } as any) : null));
        em.find.mockImplementation(async (entity: any) => (entity === TestRunItem ? run.items : []));

        await expect(starter.startNewExecution(1, { id: 7, sub: null }))
          .rejects.toThrow(/None of this run's test cases are available/);
      });
    });

    describe('jobs emptied by test case deletion', () => {
      const twoJobLayout = (second: Array<{ testCaseId: number }>) => {
        const layout = mockExecutionLayout([{ testCaseId: 5 }]) as any;
        layout.phases = [{ id: 'p2', name: 'P2' }, { id: 'p3', name: 'P3' }];
        layout.jobs[0] = { ...layout.jobs[0], id: 'job-a', phaseId: 'p2' };
        layout.jobs.push({ ...layout.jobs[0], id: 'job-b', name: 'Second', phase: 'P3', phaseId: 'p3', assignments: second });
        return layout;
      };
      const items = () => [dispatchMockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101', testCase: { refId: 'TC-101' } as any })];
      const compile = (layout: any) =>
        (dispatchPlanner as any).compileExecutionLayoutDispatchYaml(layout, 'main', 10, items()) as string;

      it('skips a job with no assignments instead of letting it run every test', () => {
        const yaml = compile(twoJobLayout([]));

        expect(yaml).toContain('All cases');
        expect(yaml).not.toContain('Second');
        expect(yaml).toContain('TC-101');
      });

      it('refuses to dispatch when no job has any test case left', () => {
        const layout = twoJobLayout([]);
        layout.jobs[0].assignments = [];

        expect(() => compile(layout)).toThrow(/No job has any test case assigned/);
      });

      it('refuses a job whose assignments match no scenario in the build', () => {
        expect(() => compile(twoJobLayout([{ testCaseId: 999 }]))).toThrow(/would run every test/);
      });
    });

    describe('layout compiled against the configured cases', () => {
      const arrangeConfigured = (cases: Array<Record<string, unknown>>, layout: any, outlineSelections: unknown[] = []) => {
        const run = triggeredRun({
          id: 1, executionMode: 'automated', projectId: 10, testSuiteId: 2, testSuiteWorkflowId: 3,
          items: [dispatchMockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101' })],
        } as any);
        automationConfigRepo.findOne.mockResolvedValue({ testRunId: 1, testSuiteWorkflowId: 3, branch: 'main', commit: null, version: 2, executionLayout: layout, outlineSelections });
        configuredTestCaseRepo.find.mockResolvedValue(cases.map((c) => ({ testRunId: 1, testCaseId: c.id })));
        testCaseRepo.find.mockResolvedValue(cases);
        usersService.resolveGithubToken.mockResolvedValue('github-pat');
        testSuiteRepo.findOne.mockResolvedValue({ id: 2, projectId: 10 } as any);
        projectRepo.findOne.mockResolvedValue({ id: 10, githubRepoOwner: 'testsaurus' } as any);
        workflowRepo.findOne.mockResolvedValue({ id: 3, suiteId: 2, githubRepoName: 'qa-workflows', defaultBranch: 'main', workflowFile: '.github/workflows/run-tests.yml' } as any);
        return run;
      };

      it('compiles the layout against the configured cases, not the stale current build', async () => {
        const layout = mockExecutionLayout([{ testCaseId: 5 }]) as any;
        layout.phases = [{ id: 'p2', name: 'P2' }];
        layout.jobs[0] = { ...layout.jobs[0], id: 'job-a', phaseId: 'p2' };
        layout.jobs.push({ ...layout.jobs[0], id: 'job-b', name: 'Order Tag', assignments: [{ testCaseId: 6 }, { testCaseId: 7 }] });
        const run = arrangeConfigured(
          [5, 6, 7].map((id) => ({ id, refId: `TC-${id}`, title: `Case ${id}`, content: '', tags: [], folderId: null, projectId: 10 })),
          layout,
        );

        const ctx = await (dispatchPlanner as any).resolveGithubDispatchContext(run, { id: 7, sub: null });

        expect(ctx.jobPlanYaml).toContain('TC-5');
        expect(ctx.jobPlanYaml).toContain('TC-6');
        expect(ctx.jobPlanYaml).toContain('TC-7');
      });

      it('honours outline row selections when compiling from the configured cases', async () => {
        const outline = [
          'Feature: F',
          '  Scenario Outline: Login <user>',
          '    Given a user <user>',
          '    Examples:',
          '      | user |',
          '      | a    |',
          '      | b    |',
        ].join('\n');
        const layout = mockExecutionLayout([{ testCaseId: 5, rowIndexes: [1] }]) as any;
        const run = arrangeConfigured(
          [{ id: 5, refId: 'TC-5', title: 'Outline', content: outline, tags: [], folderId: null, projectId: 10 }],
          layout,
          [{ testCaseId: 5, rowIndexes: [1] }],
        );

        const ctx = await (dispatchPlanner as any).resolveGithubDispatchContext(run, { id: 7, sub: null });

        expect(ctx.jobPlanYaml).toContain('TC-5#1');
        expect(ctx.jobPlanYaml).not.toContain('TC-5#0');
      });
    });

    const dispatchMockItem = (overrides: Partial<TestRunItem> = {}): TestRunItem => {
      const refId = (overrides.testCase as { refId?: string } | undefined)?.refId ?? 'TC-101';
      return mockItem({
        tcRefId: overrides.tcRefId ?? refId,
        testCase: { refId } as any,
        ...overrides,
      });
    };

    const mockDispatchFreezeTransaction = (run: TestRun) => {
      const execution =
        run.currentExecution ??
        mockExecution({ id: run.currentExecutionId ?? 100, testRunId: run.id });
      em.findOne.mockImplementation(async (entity: any, opts: any = {}) => {
        if (entity === TestRun) {
          return mockRun({
            ...run,
            id: opts.where?.id ?? run.id,
            executionMode: 'automated',
            currentExecution: execution,
          });
        }
        if (entity === TestRunExecution) {
          return mockExecution({
            ...execution,
            id: opts.where?.id ?? execution.id,
            testRunId: opts.where?.testRunId ?? run.id,
          });
        }
        return null;
      });
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunItem) return run.items ?? [];
        // The configured cases still exist, so the unavailable-case guard stays quiet.
        if (entity === TestCase) {
          return [...new Set((run.items ?? []).map((item: any) => item.testCaseId))].map((id) => ({
            id, refId: `TC-${id}`, title: `Case ${id}`, content: '', tags: [], folderId: null, projectId: run.projectId,
          }));
        }
        return [];
      });
    };

    const mockRerunBuildLock = (run: TestRun) => {
      const execution = run.currentExecution ?? mockExecution();
      em.findOne.mockImplementation(async (entity: any) => {
        if (entity === TestRun) return run;
        if (entity === TestRunExecution) return execution;
        return null;
      });
    };

    it('includes comma-separated test case refs in workflow inputs', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'feature/dispatch',
        items: [
          dispatchMockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101', testCase: { refId: 'TC-101' } as any }),
          dispatchMockItem({ id: 11, testCaseId: 6, tcRefId: 'TC-205', testCase: { refId: 'TC-205' } as any }),
          dispatchMockItem({ id: 12, testCaseId: 7, tcRefId: 'TC-309', testCase: { refId: 'TC-309' } as any }),
        ],
      } as any);
      const updatedRun = mockRun({ ...run, status: 'pending', startedAt: FIXED_DATE } as any);
      automationConfigRepo.findOne.mockResolvedValue({
        testRunId: 1,
        testSuiteWorkflowId: 3,
        branch: 'feature/dispatch',
        commit: null,
        version: 1,
        executionLayout: mockExecutionLayout([
          { testCaseId: 5 },
          { testCaseId: 6 },
          { testCaseId: 7 },
        ]),
      });
      configuredTestCaseRepo.find.mockResolvedValue([
        { testRunId: 1, testCaseId: 5 },
        { testRunId: 1, testCaseId: 6 },
        { testRunId: 1, testCaseId: 7 },
      ]);
      testCaseRepo.find.mockResolvedValue([
        { id: 5, refId: 'TC-101' },
        { id: 6, refId: 'TC-205' },
        { id: 7, refId: 'TC-309' },
      ]);

      // findOne is hit three times: the source run, the run reloaded inside
      // startNewExecution, then the final dispatched run.
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({
          id: 101,
          executionIndex: 2,
          status: 'created',
          branch: 'feature/dispatch',
        }),
      } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(updatedRun)
        .mockResolvedValue(updatedRun);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
      mockDispatchFreezeTransaction(dispatchedRun);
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

      await dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } });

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
      expect(JSON.parse(request.body).inputs).toMatchObject({
        testsaurusRunId: '1',
        testsaurusRunName: 'Run — Execution #2 (Run #1)',
        testsaurusExecutionId: '101',
        testsaurusProjectId: '10',
        testsaurusSuiteId: '2',
        testsaurusTestCases: 'TC-101,TC-205,TC-309',
        testsaurusJobConfigKey: 'QAFM-HDFE',
        testsaurusJobConfig: expect.stringContaining('name: QAFM-HDFE'),
      });
    });

    it('rejects dispatch when automation config has no execution layout', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'feature/dispatch',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      automationConfigRepo.findOne.mockResolvedValue({
        testRunId: 1,
        testSuiteWorkflowId: 3,
        branch: 'feature/dispatch',
        commit: null,
        version: 1,
      });
      configuredTestCaseRepo.find.mockResolvedValue([{ testRunId: 1, testCaseId: 5 }]);
      testCaseRepo.find.mockResolvedValue([{ id: 5, refId: 'TC-101' }]);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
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

      await expect(dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } }))
        .rejects.toThrow('Execution layout is required before dispatch');
    });

    it('includes execution layout inputs when automation config stores a layout', async () => {
      automationConfigRepo.findOne.mockResolvedValue({
        testRunId: 1,
        testSuiteWorkflowId: 3,
        branch: 'main',
        commit: null,
        version: 1,
        executionLayout: {
          planKey: 'QAFM-HDFE',
          planEnv: [
            { key: 'NV_QA_AUTOMATION_MODE', value: 'api' },
            { key: 'NV_QA_TESTSAURUS_PLAN', value: '1' },
            { key: 'NV_QA_PROJECT_ID', value: '10' },
          ],
          jobs: [{
            name: 'All cases',
            phase: 'P2',
            env: [
              { key: 'NV_SYSTEM_ID', value: 'id' },
              { key: 'NV_QA_TEST_DATA', value: 'all.yaml' },
            ],
            assignments: [
              { testCaseId: 5 },
              { testCaseId: 6 },
              { testCaseId: 7 },
            ],
          }],
        },
      });

      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [
          dispatchMockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101', testCase: { refId: 'TC-101' } as any }),
          dispatchMockItem({ id: 11, testCaseId: 6, tcRefId: 'TC-205', testCase: { refId: 'TC-205' } as any }),
          dispatchMockItem({ id: 12, testCaseId: 7, tcRefId: 'TC-309', testCase: { refId: 'TC-309' } as any }),
        ],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      const updatedRun = mockRun({ ...dispatchedRun, status: 'pending', startedAt: FIXED_DATE } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(updatedRun)
        .mockResolvedValue(updatedRun);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
      mockDispatchFreezeTransaction(dispatchedRun);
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
      configuredTestCaseRepo.find.mockResolvedValue([5, 6, 7].map((testCaseId) => ({ testRunId: 1, testCaseId })));
      testCaseRepo.find.mockResolvedValue([
        { id: 5, refId: 'TC-101' },
        { id: 6, refId: 'TC-205' },
        { id: 7, refId: 'TC-309' },
      ]);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } });

      const [, request] = (global.fetch as any).mock.calls[0];
      const inputs = JSON.parse(request.body).inputs;
      expect(inputs).toMatchObject({
        testsaurusJobConfigKey: 'QAFM-HDFE',
        testsaurusJobConfig: expect.stringContaining('name: QAFM-HDFE'),
      });
      expect(inputs.testsaurusJobConfig).toContain('NV_QA_TESTSAURUS_REFS');
      expect(inputs.testsaurusJobConfig).toContain('TC-101,TC-205,TC-309');
    });

    it('re-run calls GitHub failed-jobs rerun without workflow dispatch', async () => {
      const snapshottedYaml = retryPlan('TC-101,TC-205');
      const targetExecution = mockExecution({
        id: 100,
        executionIndex: 3,
        status: 'failed',
        branch: 'main', commit: 'saved-sha', githubRunId: '555',
        jobPlanKey: 'QAFM-HDFE',
        jobPlanYaml: snapshottedYaml,
      });
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: targetExecution,
        items: [mockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101', executionStatus: 'failed' }), mockItem({ id: 11, testCaseId: 6, tcRefId: 'TC-205', executionStatus: 'passed' })],
      } as any);
      automationConfigRepo.findOne.mockResolvedValue({
        testRunId: 1,
        testSuiteWorkflowId: 3,
        branch: 'main',
        commit: null,
        version: 2,
        executionLayout: {
          planKey: 'NEW-LAYOUT',
          planEnv: [{ key: 'NV_QA_TESTSAURUS_PLAN', value: '1' }],
          jobs: [],
        },
      });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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
      global.fetch = vi.fn();
      mockRerunBuildLock(run);

      await rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 });

      expect(githubService.getWorkflowRun).toHaveBeenCalledWith('testsaurus', 'qa-workflows', 'github-pat', '555');
      expect(githubService.rerunFailedJobs).toHaveBeenCalledWith('testsaurus', 'qa-workflows', 'github-pat', '555');
      expect(global.fetch).not.toHaveBeenCalled();
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('rejects dispatch when configured test cases have missing or blank refs', async () => {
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
      configuredTestCaseRepo.find.mockResolvedValue([5, 6, 7, 8].map((testCaseId) => ({ testRunId: 1, testCaseId })));
      testCaseRepo.find.mockResolvedValue([
        { id: 5, refId: 'TC-101' },
        { id: 6, refId: '   ' },
        { id: 7, refId: null },
        { id: 8, refId: ' TC-309 ' },
      ]);

      // findOne is hit three times: the source run, the run reloaded inside
      // startNewExecution, then the final dispatched run.
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(updatedRun);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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

      await expect(dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } })).rejects.toThrow(
        'Every configured test case must have a reference ID',
      );
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('opens a new execution after the dispatch succeeds', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValue(dispatchedRun);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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
      mockDispatchFreezeTransaction(dispatchedRun);
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } });

      // A new execution is claimed in a transaction rather than the current one
      // being wiped, so prior builds stay in history.
      expect(dataSource.transaction).toHaveBeenCalled();
      expect(storage.delete).not.toHaveBeenCalled();
      expect(em.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 101, status: 'pending' }),
      );
    });

    it('dispatches selected outline row refs from a pristine execution', async () => {
      const outlineContent = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const parent = dispatchMockItem({
        id: 20,
        testCaseId: 5,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotSteps: { rawContent: outlineContent },
        testCase: { refId: 'FEED-1', content: outlineContent } as any,
      });
      const child0 = dispatchMockItem({
        id: 21,
        parentOutlineId: 20,
        outlineIdx: 0,
        tcRefId: 'FEED-1#0',
        testCase: { refId: 'FEED-1' } as any,
      });
      const run = mockRun({
        id: 56,
        name: 'Outline subset',
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [parent, child0],
      } as any);
      automationConfigRepo.findOne.mockResolvedValue({
        testRunId: 56,
        testSuiteWorkflowId: 3,
        branch: 'main',
        commit: null,
        version: 1,
        executionLayout: mockExecutionLayout([{ testCaseId: 5, rowIndexes: [0] }]),
      });
      configuredTestCaseRepo.find.mockResolvedValue([{ testRunId: 56, testCaseId: 5 }]);
      testCaseRepo.find.mockResolvedValue([{ id: 5, refId: 'FEED-1', content: outlineContent }]);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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
      mockDispatchFreezeTransaction(run);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await dispatchTestRunToGithub.execute({ id: 56, actor: { id: 7, sub: null } });

      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusTestCases).toBe('FEED-1#0');
    });

    it('keeps row ids when every Examples row is selected', async () => {
      const outlineContent = [
        'Scenario Outline: feed',
        'Given I feed <food>',
        'Examples:',
        '| food |',
        '| apple |',
        '| banana |',
      ].join('\n');
      const execution = mockExecution({ id: 100, testSuiteWorkflowId: 3, branch: 'main' });
      const parent = dispatchMockItem({
        id: 20,
        testCaseId: 5,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotSteps: { rawContent: outlineContent },
      });
      const run = mockRun({
        id: 56,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        currentExecution: execution,
        items: [
          parent,
          dispatchMockItem({ id: 21, testCaseId: 5, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'FEED-1#0' }),
          dispatchMockItem({ id: 22, testCaseId: 5, parentOutlineId: 20, outlineIdx: 1, tcRefId: 'FEED-1#1' }),
        ],
      } as any);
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
      testCaseRepo.find.mockResolvedValue([{ id: 5, refId: 'FEED-1', content: outlineContent }]);

      const context = await (dispatchPlanner as any).resolveGithubDispatchContext(run, { id: 7, sub: null }, execution);

      expect(context.testCaseRefs).toEqual(['FEED-1#0', 'FEED-1#1']);
    });

    it('keeps the row id when the only Examples row is selected', async () => {
      const outlineContent = [
        'Scenario Outline: ageing parcel',
        'Given the ticket type is <ticket_type>',
        'Examples:',
        '| ticket_type |',
        '| Missing |',
      ].join('\n');
      const execution = mockExecution({ id: 100, testSuiteWorkflowId: 3, branch: 'main' });
      const parent = dispatchMockItem({
        id: 20,
        testCaseId: 5,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotSteps: { rawContent: outlineContent },
      });
      const run = mockRun({
        id: 56,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        currentExecution: execution,
        items: [
          parent,
          dispatchMockItem({ id: 21, testCaseId: 5, parentOutlineId: 20, outlineIdx: 0, tcRefId: 'LM-321#0' }),
        ],
      } as any);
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
      testCaseRepo.find.mockResolvedValue([{ id: 5, refId: 'LM-321', content: outlineContent }]);

      const context = await (dispatchPlanner as any).resolveGithubDispatchContext(run, { id: 7, sub: null }, execution);

      expect(context.testCaseRefs).toEqual(['LM-321#0']);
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
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
      const startSpy = vi.spyOn(starter, 'startNewExecution');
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
      mockDispatchFreezeTransaction(run);
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await dispatchTestRunToGithub.execute({ id: 56, actor: { id: 7, sub: null } });

      expect(startSpy).not.toHaveBeenCalled();
      // Nothing has run in it yet, so there are no stale results to clear.
      expect(storage.delete).not.toHaveBeenCalled();
      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusRunName).toBe('Lan — Execution #1 (Run #56)');
      // The run's own execution #1 is the one marked pending and dispatched.
      expect(em.save).toHaveBeenCalledWith(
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
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValue(dispatchedRun);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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
      mockDispatchFreezeTransaction(dispatchedRun);
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      // Existing max executionIndex is 1, so the dispatch announces #2.
      executionRepo.createQueryBuilder().getRawOne.mockResolvedValue({ max: '1' });
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await dispatchTestRunToGithub.execute({ id: 56, actor: { id: 7, sub: null } });

      const [, request] = (global.fetch as any).mock.calls[0];
      expect(JSON.parse(request.body).inputs.testsaurusRunName).toBe('Lan — Execution #2 (Run #56)');
    });

    it('rerun uses the linked GitHub run id for the current execution', async () => {
      const run = mockRun({
        id: 56,
        name: 'Lan',
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: retryExecution(),
        items: [mockItem({ id: 10, testCaseId: 5, executionStatus: 'failed', testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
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
      mockRerunBuildLock(run);

      await rerunGithubBuild.execute({ id: 56, actor: { id: 7, sub: null }, executionId: 100 });

      expect(githubService.rerunFailedJobs).toHaveBeenCalledWith('testsaurus', 'qa-workflows', 'github-pat', '555');
      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 100, status: 'running', finishedAt: null }),
      );
    });

    it('returns without waiting on run correlation', async () => {
      const run = triggeredRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      const dispatchedRun = mockRun({
        ...run,
        currentExecutionId: 101,
        currentExecution: mockExecution({ id: 101, executionIndex: 2, status: 'created' }),
      } as any);
      vi.spyOn(reader, 'findOne')
        .mockResolvedValueOnce(run)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValueOnce(dispatchedRun)
        .mockResolvedValue(dispatchedRun);
      // Correlation is deliberately slow — the dispatch must not await it.
      const correlate = vi
        .spyOn(githubBuilds as any, 'correlateGithubRun')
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
      mockDispatchFreezeTransaction(dispatchedRun);
      em.save.mockImplementation(async (value: any) =>
        Array.isArray(value) ? value : { id: 101, ...value },
      );
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      // Resolves despite correlation never settling.
      await dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } });

      expect(correlate).toHaveBeenCalledWith(1, 101, expect.objectContaining({ repoName: 'qa-workflows' }));
      // Only the dispatch POST — no correlation lookup on the request path.
      expect((global.fetch as any).mock.calls).toHaveLength(1);
      expect(em.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending', githubRunId: null }),
      );
    });

    it('correlateGithubRun retries, then stores the run id on the execution', async () => {
      const execution = mockExecution({
        id: 101,
        executionIndex: 2,
        status: 'pending',
        commit: null,
        startedAt: FIXED_DATE,
      });
      executionRepo.findOne.mockResolvedValue(execution);
      executionRepo.find.mockResolvedValue([]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, name: 'Run', currentExecutionId: 999 } as any));
      const find = vi
        .spyOn(githubBuilds as any, 'findMatchingGithubRun')
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 424242, html_url: 'https://github.com/run/424242' });
      const wait = vi.spyOn(githubBuilds as any, 'wait').mockResolvedValue(undefined);

      await (githubBuilds as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(find).toHaveBeenCalledTimes(2);
      expect(find).toHaveBeenCalledWith(
        'testsaurus',
        'qa-workflows',
        '.github/workflows/run-tests.yml',
        'main',
        'pat',
        expect.objectContaining({
          expectedDisplayTitle: 'Run — Execution #2 (Run #1)',
          notBefore: FIXED_DATE,
          excludeRunIds: expect.any(Set),
        }),
      );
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
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1 }));
      executionRepo.findOne.mockResolvedValue(
        mockExecution({ id: 101, status: 'completed', githubRunId: null }),
      );
      const find = vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue({ id: 7, html_url: 'u' });

      await (githubBuilds as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(find).not.toHaveBeenCalled();
      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('attaches a missing workflow link after the execution has finished', async () => {
      const execution = mockExecution({
        id: 101,
        executionIndex: 2,
        status: 'completed',
        startedAt: FIXED_DATE,
        githubRunId: null,
        githubWorkflowUrl: null,
        commit: 'abc',
      });
      executionRepo.findOne.mockResolvedValue(execution);
      executionRepo.find.mockResolvedValue([]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, name: 'Run', currentExecutionId: 101 } as any));
      const find = vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue({
        id: 77,
        html_url: 'https://github.com/example/actions/runs/77',
      });

      await (githubBuilds as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(find).toHaveBeenCalledTimes(1);
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        id: 101,
        status: 'completed',
        githubRunId: '77',
        githubWorkflowUrl: 'https://github.com/example/actions/runs/77',
      }));
    });

    it('does not let an older correlation overwrite a newer dispatch', async () => {
      executionRepo.findOne
        .mockResolvedValueOnce(mockExecution({
          id: 101,
          executionIndex: 2,
          status: 'pending',
          startedAt: FIXED_DATE,
          githubDispatchAttempt: 'attempt-1',
          commit: null,
        }))
        .mockResolvedValueOnce(mockExecution({
          id: 101,
          executionIndex: 2,
          status: 'pending',
          startedAt: new Date('2026-01-01T00:00:05.000Z'),
          githubDispatchAttempt: 'attempt-2',
          commit: null,
          githubRunId: null,
        }));
      executionRepo.find.mockResolvedValue([]);
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, name: 'Run' }));
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue({ id: 1, html_url: 'https://github.com/example/actions/runs/1' });
      vi.spyOn(githubBuilds as any, 'wait').mockResolvedValue(undefined);

      await (githubBuilds as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('correlateGithubRun does not store a run id when no matching workflow run appears', async () => {
      const execution = mockExecution({
        id: 101,
        executionIndex: 2,
        status: 'pending',
        commit: null,
        startedAt: FIXED_DATE,
      });
      executionRepo.findOne.mockResolvedValue(execution);
      executionRepo.find.mockResolvedValue([]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, name: 'Run' }));
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
      vi.spyOn(githubBuilds as any, 'wait').mockResolvedValue(undefined);

      await (githubBuilds as any).correlateGithubRun(1, 101, {
        suiteId: 2,
        githubToken: 'pat',
        repoOwner: 'testsaurus',
        repoName: 'qa-workflows',
        branch: 'main',
        workflowPath: '.github/workflows/run-tests.yml',
      });

      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 101,
          githubRunId: null,
          githubWorkflowUrl: null,
        }),
      );
    });

    describe('findMatchingGithubRun', () => {
      const dispatchCtx = {
        owner: 'testsaurus',
        repo: 'qa-workflows',
        workflowPath: '.github/workflows/run-tests.yml',
        branch: 'main',
        token: 'pat',
      };
      const criteria = {
        expectedDisplayTitle: 'Run — Execution #2 (Run #1)',
        notBefore: new Date('2026-01-01T00:00:00.000Z'),
        excludeRunIds: new Set<string>(),
      };

      const mockWorkflowRunsResponse = (workflowRuns: Array<Record<string, unknown>>) => {
        global.fetch = vi.fn().mockResolvedValue({
          ok: true,
          json: async () => ({ workflow_runs: workflowRuns }),
        } as any);
      };

      it('matches by display_title and created_at', async () => {
        mockWorkflowRunsResponse([
          {
            id: 100,
            html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/100',
            display_title: 'Run — Execution #1 (Run #1)',
            created_at: '2026-01-01T00:00:01.000Z',
          },
          {
            id: 200,
            html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/200',
            display_title: 'Run — Execution #2 (Run #1)',
            created_at: '2026-01-01T00:00:02.000Z',
          },
        ]);

        const matched = await (githubBuilds as any).findMatchingGithubRun(
          dispatchCtx.owner,
          dispatchCtx.repo,
          dispatchCtx.workflowPath,
          dispatchCtx.branch,
          dispatchCtx.token,
          criteria,
        );

        expect(matched).toEqual({
          id: 200,
          html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/200',
        });
      });

      it('skips runs created before the execution started', async () => {
        mockWorkflowRunsResponse([
          {
            id: 300,
            html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/300',
            display_title: 'Run — Execution #2 (Run #1)',
            created_at: '2025-12-31T23:59:59.000Z',
          },
        ]);

        const matched = await (githubBuilds as any).findMatchingGithubRun(
          dispatchCtx.owner,
          dispatchCtx.repo,
          dispatchCtx.workflowPath,
          dispatchCtx.branch,
          dispatchCtx.token,
          criteria,
        );

        expect(matched).toBeNull();
      });

      it('accepts a same-second workflow run when dispatch started mid-second', async () => {
        mockWorkflowRunsResponse([
          {
            id: 250,
            display_title: 'Run — Execution #2 (Run #1)',
            created_at: '2026-01-01T00:00:00.000Z',
          },
        ]);

        const matched = await (githubBuilds as any).findMatchingGithubRun(
          dispatchCtx.owner,
          dispatchCtx.repo,
          dispatchCtx.workflowPath,
          dispatchCtx.branch,
          dispatchCtx.token,
          { ...criteria, notBefore: new Date('2026-01-01T00:00:00.250Z') },
        );

        expect(matched).toEqual({
          id: 250,
          html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/250',
        });
      });

      it('keeps searching past the first page of workflow runs', async () => {
        global.fetch = vi.fn().mockImplementation(async (url: string) => {
          const page = new URL(url).searchParams.get('page');
          const workflow_runs = page === '2'
            ? [{
              id: 880,
              html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/880',
              display_title: 'Run — Execution #2 (Run #1)',
              created_at: '2026-01-01T00:00:02.000Z',
            }]
            : Array.from({ length: 100 }, (_, index) => ({
              id: index + 1,
              display_title: 'Other workflow',
              created_at: '2026-01-01T00:00:02.000Z',
            }));
          return { ok: true, json: async () => ({ workflow_runs }) };
        });

        const matched = await (githubBuilds as any).findMatchingGithubRun(
          dispatchCtx.owner,
          dispatchCtx.repo,
          dispatchCtx.workflowPath,
          dispatchCtx.branch,
          dispatchCtx.token,
          criteria,
        );

        expect(matched?.id).toBe(880);
        expect(global.fetch).toHaveBeenCalledTimes(2);
      });

      it('skips run ids already linked to other executions', async () => {
        mockWorkflowRunsResponse([
          {
            id: 400,
            html_url: 'https://github.com/testsaurus/qa-workflows/actions/runs/400',
            display_title: 'Run — Execution #2 (Run #1)',
            created_at: '2026-01-01T00:00:03.000Z',
          },
        ]);

        const matched = await (githubBuilds as any).findMatchingGithubRun(
          dispatchCtx.owner,
          dispatchCtx.repo,
          dispatchCtx.workflowPath,
          dispatchCtx.branch,
          dispatchCtx.token,
          { ...criteria, excludeRunIds: new Set(['400']) },
        );

        expect(matched).toBeNull();
      });
    });

    it('rejects rerunning historical executions without clearing results', async () => {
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
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      vi.spyOn(githubBuilds as any, 'findMatchingGithubRun').mockResolvedValue(null);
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

      await expect(rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 })).rejects.toThrow('Only the current build');
      expect(storage.delete).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('rerunGithubBuild leaves results intact when GitHub rejects the rerun', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: retryExecution(),
        items: [mockItem({ id: 10, testCaseId: 5, executionStatus: 'failed', testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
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
      githubService.rerunFailedJobs.mockRejectedValue(new BadRequestException('GitHub failed-jobs rerun failed: boom'));
      mockRerunBuildLock(run);

      await expect(rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 })).rejects.toThrow(/GitHub failed-jobs rerun failed/);
      expect(storage.delete).not.toHaveBeenCalled();
      expect(itemRepo.save).not.toHaveBeenCalled();
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        id: 100,
        status: 'failed',
        githubRunId: '555',
      }));
    });

    it('keeps the build slot when a failed-jobs rerun fails before a response', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: retryExecution(),
        items: [mockItem({ id: 10, testCaseId: 5, executionStatus: 'failed', testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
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
      githubService.rerunFailedJobs.mockRejectedValue(new TypeError('network down'));
      mockRerunBuildLock(run);

      await expect(rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 })).rejects.toThrow(/network down/);
      expect(executionRepo.save).not.toHaveBeenCalled();
      expect(em.save).toHaveBeenCalledWith(expect.objectContaining({ id: 100, status: 'running' }));
    });

    it('rejects a new dispatch while another execution is active', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      mockDispatchFreezeTransaction(run);
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunItem) return run.items ?? [];
        if (entity === TestRunExecution) {
          return [mockExecution({
            id: 999,
            executionIndex: 4,
            status: 'running',
            trigger: 'github',
            startedAt: FIXED_DATE,
            githubRunId: '42',
          })];
        }
        return [];
      });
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
      global.fetch = vi.fn().mockResolvedValue({ ok: true } as any);

      await expect(dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } })).rejects.toThrow(/already active/);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('keeps the build slot when GitHub dispatch fails before a response', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      mockDispatchFreezeTransaction(run);
      const markFailed = vi.spyOn(dispatchTestRunToGithub as any, 'markDispatchFailed');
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
      global.fetch = vi.fn().mockRejectedValue(new TypeError('network down'));

      await expect(dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } })).rejects.toThrow(/network down/);
      expect(markFailed).not.toHaveBeenCalled();
    });

    it('rejects a re-run while another build is active', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        currentExecutionId: 100,
        currentExecution: retryExecution(),
        items: [mockItem({ id: 10, testCaseId: 5, tcRefId: 'TC-101', executionStatus: 'failed', testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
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
      mockRerunBuildLock(run);
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunExecution) {
          return [mockExecution({ id: 999, executionIndex: 8, status: 'pending', trigger: 'github', startedAt: FIXED_DATE })];
        }
        return [];
      });

      await expect(rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 })).rejects.toThrow(/already active/);
      expect(githubService.rerunFailedJobs).not.toHaveBeenCalled();
    });

    it('does not treat an outline parent as a failed scenario', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        currentExecutionId: 100,
        currentExecution: retryExecution(),
        items: [
          mockItem({
            id: 1,
            tcRefId: 'TC-101',
            executionStatus: 'failed',
            snapshotSteps: { rawContent: 'Scenario Outline: login' } as any,
          }),
          mockItem({ id: 2, parentOutlineId: 1, tcRefId: 'TC-101#0', executionStatus: 'passed' }),
        ],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);

      await expect(rerunGithubBuild.execute({ id: 1, actor: { id: 7, sub: null }, executionId: 100 })).rejects.toThrow('No failed scenarios to retry');
      expect(githubService.rerunFailedJobs).not.toHaveBeenCalled();
    });

    it('stops the linked workflow run and keeps the slot until GitHub confirms', async () => {
      const execution = mockExecution({
        id: 100,
        executionIndex: 4,
        status: 'running',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        startedAt: FIXED_DATE,
      });
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        currentExecutionId: 100,
        currentExecution: execution,
        status: 'running',
      });
      executionRepo.find.mockResolvedValue([execution]);
      em.findOne.mockImplementation(async (entity: any) => {
        if (entity === TestRun) return run;
        if (entity === TestRunExecution) return execution;
        return null;
      });
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'in_progress', conclusion: null });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);

      await stopGithubBuild.execute({ id: 1, actor: { id: 7, sub: null } });

      expect(githubService.cancelWorkflowRun).toHaveBeenCalledWith('testsaurus', 'qa-workflows', 'github-pat', '555');
      expect(em.save).toHaveBeenCalledWith(expect.objectContaining({ id: 100, status: 'stopping' }));
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('does not send a second GitHub cancel while the build is already stopping', async () => {
      const execution = mockExecution({
        id: 100,
        executionIndex: 4,
        status: 'stopping',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        startedAt: FIXED_DATE,
      });
      executionRepo.find.mockResolvedValue([execution]);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'in_progress', conclusion: null });
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ id: 1, status: 'stopping', currentExecution: execution }));

      await stopGithubBuild.execute({ id: 1, actor: { id: 7, sub: null } });

      expect(githubService.cancelWorkflowRun).not.toHaveBeenCalled();
    });

    it('does not cancel a build that is not linked yet', async () => {
      executionRepo.find.mockResolvedValue([
        mockExecution({ id: 100, status: 'pending', githubRunId: null, githubRepoOwner: 'testsaurus', githubRepoName: 'qa-workflows' }),
      ]);

      await expect(stopGithubBuild.execute({ id: 1, actor: { id: 7, sub: null } })).rejects.toThrow(/not linked/);
      expect(githubService.cancelWorkflowRun).not.toHaveBeenCalled();
    });

    it('records an externally cancelled workflow without changing scenario results', async () => {
      const execution = mockExecution({
        id: 100,
        executionIndex: 4,
        status: 'running',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        githubActorUserId: 7,
        startedAt: FIXED_DATE,
      });
      executionRepo.find.mockResolvedValue([execution]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'completed', conclusion: 'cancelled' });
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, projectId: 10, currentExecutionId: 100 }));
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ id: 1, status: 'cancelled' }));

      await githubBuilds.syncGithubBuild(1, { id: null, sub: null });

      expect(githubService.getWorkflowRun).toHaveBeenCalledWith('testsaurus', 'qa-workflows', 'github-pat', '555');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        id: 100,
        status: 'cancelled',
      }));
      expect(itemRepo.save).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        { id: null, sub: null },
        expect.objectContaining({ action: 'github_cancel_observed', githubRunId: '555' }),
      );
    });

    it('records an external cancel even when a signed-in user is polling', async () => {
      const execution = mockExecution({
        id: 100,
        executionIndex: 4,
        status: 'running',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        githubActorUserId: 7,
        startedAt: FIXED_DATE,
      });
      executionRepo.find.mockResolvedValue([execution]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'completed', conclusion: 'cancelled' });
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, projectId: 10, currentExecutionId: 100 }));
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ id: 1, status: 'cancelled' }));

      await githubBuilds.syncGithubBuild(1, { id: 7, sub: 'viewer' });

      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun',
        1,
        10,
        'updated',
        { id: null, sub: null },
        expect.objectContaining({ action: 'github_cancel_observed', observedByUserId: 7, githubRunId: '555' }),
      );
    });

    it('does not mark a stopping build completed when GitHub reports success without results', async () => {
      const execution = mockExecution({
        id: 100,
        status: 'stopping',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        githubActorUserId: 7,
      });
      executionRepo.find.mockResolvedValue([execution]);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'completed', conclusion: 'success' });
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ id: 1, status: 'stopping' }));

      await githubBuilds.syncGithubBuild(1, { id: 7, sub: null });

      expect(executionRepo.save).not.toHaveBeenCalled();
      expect(execution.status).toBe('stopping');
    });

    it('publishes a cancelled GitHub check without inventing scenario results', async () => {
      const execution = mockExecution({
        id: 100,
        status: 'running',
        commit: 'abc123',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        githubActorUserId: 7,
        startedAt: FIXED_DATE,
      });
      executionRepo.find.mockResolvedValue([execution]);
      executionRepo.save.mockImplementation(async (value: any) => value);
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({ status: 'completed', conclusion: 'cancelled' });
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, projectId: 10, currentExecutionId: 100 }));
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ id: 1, status: 'cancelled' }));
      global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 91 }) } as any);

      await githubBuilds.syncGithubBuild(1, { id: null, sub: null });

      expect(global.fetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/testsaurus/qa-workflows/check-runs',
        expect.objectContaining({
          method: 'POST',
          body: expect.stringContaining('"conclusion":"cancelled"'),
        }),
      );
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('does not create an execution when the dispatch is rejected', async () => {
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        projectId: 10,
        testSuiteId: 2,
        testSuiteWorkflowId: 3,
        branch: 'main',
        items: [dispatchMockItem({ id: 10, testCaseId: 5, testCase: { refId: 'TC-101' } as any })],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      const startSpy = vi.spyOn(starter, 'startNewExecution');
      mockDispatchFreezeTransaction(run);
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

      await expect(dispatchTestRunToGithub.execute({ id: 1, actor: { id: 7, sub: null } })).rejects.toThrow(
        /GitHub workflow dispatch failed/,
      );
      expect(startSpy).not.toHaveBeenCalled();
    });
  });

  describe('finished GitHub run reconciliation', () => {
    const NOW = new Date('2026-01-01T12:00:00Z');
    const runningExecution = (overrides: Record<string, unknown> = {}) => mockExecution({
      id: 100,
      executionIndex: 4,
      status: 'running',
      githubRunId: '555',
      githubRepoOwner: 'testsaurus',
      githubRepoName: 'qa-workflows',
      githubActorUserId: 7,
      startedAt: FIXED_DATE,
      ...overrides,
    } as any);
    const arrange = (execution: TestRunExecution, workflow: Record<string, unknown> = {}) => {
      executionRepo.findOne.mockResolvedValue(execution);
      executionRepo.update.mockResolvedValue({ affected: 1 });
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRun.mockResolvedValue({
        status: 'completed',
        conclusion: 'failure',
        updatedAt: new Date(NOW.getTime() - 10 * 60_000),
        ...workflow,
      });
      runRepo.findOne.mockResolvedValue(mockRun({ id: 1, projectId: 10, currentExecutionId: 100 }));
    };

    it('fails an execution whose GitHub run failed without ingesting', async () => {
      arrange(runningExecution());
      const mirror = vi.spyOn(manualState, 'persistCurrentExecutionMirror').mockResolvedValue(undefined as any);

      const applied = await githubBuilds.reconcileFinishedGithubRun(100, 5, NOW);

      expect(applied).toBe('failed');
      expect(executionRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 100 }),
        { status: 'failed', finishedAt: NOW },
      );
      expect(mirror).toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith(
        'TestRun', 1, 10, 'updated',
        { id: null, sub: 'github build reconcile' },
        expect.objectContaining({
          action: 'github_completion_reconciled',
          githubConclusion: 'failure',
          changes: { status: { old: 'running', new: 'failed' } },
        }),
      );
    });

    it('leaves an execution alone while its ingest is in progress', async () => {
      arrange(runningExecution({ status: 'ingesting' }), { conclusion: 'success' });

      expect(await githubBuilds.reconcileFinishedGithubRun(100, 5, NOW)).toBeNull();
      expect(githubService.getWorkflowRun).not.toHaveBeenCalled();
      expect(executionRepo.update).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('does not overwrite an ingest that landed between the read and the write', async () => {
      arrange(runningExecution());
      executionRepo.update.mockResolvedValue({ affected: 0 });

      expect(await githubBuilds.reconcileFinishedGithubRun(100, 5, NOW)).toBeNull();
      expect(auditLog.log).not.toHaveBeenCalled();
    });

    it('waits out the grace period after GitHub completed', async () => {
      arrange(runningExecution(), { updatedAt: new Date(NOW.getTime() - 60_000) });

      expect(await githubBuilds.reconcileFinishedGithubRun(100, 5, NOW)).toBeNull();
      expect(executionRepo.update).not.toHaveBeenCalled();
    });

    it('does nothing without a usable GitHub token', async () => {
      arrange(runningExecution());
      usersService.resolveGithubToken.mockResolvedValue(null);

      expect(await githubBuilds.reconcileFinishedGithubRun(100, 5, NOW)).toBeNull();
      expect(githubService.getWorkflowRun).not.toHaveBeenCalled();
      expect(executionRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('GitHub ingest', () => {
    const interruptedRun = () => {
      const execution = mockExecution({ status: 'running', githubRunId: '555' });
      const plain = mockItem({ id: 10, tcRefId: 'MM-2209', testCaseId: 5 });
      const parent = mockItem({ id: 11, tcRefId: null, testCaseId: 6,
        snapshotSteps: { rawContent: 'Scenario Outline: Shipment ID <row>\nExamples:\n| row |\n| 1 |\n| 2 |' } as any });
      const row0 = mockItem({ id: 12, tcRefId: 'MM-2118#0', testCaseId: 6, parentOutlineId: 11, outlineIdx: 0 });
      const row1 = mockItem({ id: 13, tcRefId: 'MM-2118#1', testCaseId: 6, parentOutlineId: 11, outlineIdx: 1 });
      const items = [plain, parent, row0, row1];
      const run = mockRun({ executionMode: 'automated', status: 'running', currentExecution: execution, items });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      executionRepo.findOne.mockResolvedValue(execution);
      ingestRepo.findOne.mockResolvedValue(null);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      itemRepo.save.mockImplementation(async (rows) => rows);
      itemRepo.find.mockResolvedValue(items);
      const publish = vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);
      return { run, execution, plain, parent, row0, row1, publish };
    };

    it('fails an interrupted execution while retaining one pass and two unrun selected rows', async () => {
      const { run, execution, plain, parent, row0, row1, publish } = interruptedRun();
      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'a'.repeat(64), idempotencyKey: 'interrupted-555-1', workflowOutcome: 'failure',
        results: [{ tcRefId: '@MM-2209', status: 'passed' }],
      });
      expect([plain, row0, row1].map((item) => item.executionStatus)).toEqual(['passed', 'not_executed', 'not_executed']);
      expect(parent.executionStatus).toBe('not_executed');
      expect(execution.status).toBe('failed');
      expect(runRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'failed' }));
      expect(publish).toHaveBeenCalledWith(run, execution, expect.objectContaining({
        total: 3, executed: 1, byExecutionStatus: { passed: 1, not_executed: 2 },
      }), 'failure', 1);
    });

    it('accepts a zero-result workflow failure without inventing case outcomes', async () => {
      const { execution, plain, row0, row1, publish } = interruptedRun();
      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'b'.repeat(64), idempotencyKey: 'empty-555-1', workflowOutcome: 'failure', results: [],
      });
      expect([plain, row0, row1].map((item) => item.executionStatus)).toEqual([
        'not_executed', 'not_executed', 'not_executed',
      ]);
      expect(execution.status).toBe('failed');
      expect(publish).toHaveBeenCalledWith(expect.anything(), execution, expect.objectContaining({
        total: 3, executed: 0, byExecutionStatus: { not_executed: 3 },
      }), 'failure', 1);
    });

    it('accepts an empty recovery zip only with a failure outcome', async () => {
      const { execution, plain } = interruptedRun();
      const zip = new JSZip();
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      const file = { originalname: 'reports.zip', mimetype: 'application/zip', buffer } as Express.Multer.File;
      await resultsIngestion.ingestGithubJunitFile({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        idempotencyKey: 'empty-zip-555-1', workflowOutcome: 'failure',
      }, file);
      expect(plain.executionStatus).toBe('not_executed');
      expect(execution.status).toBe('failed');
    });

    it('keeps explicit skips distinct from unrun rows in a successful final report', async () => {
      const { execution, plain, row0, row1 } = interruptedRun();
      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'c'.repeat(64), idempotencyKey: 'success-555-1', workflowOutcome: 'success',
        results: [
          { tcRefId: '@MM-2209', status: 'passed' },
          { tcRefId: '@MM-2118#0', status: 'skipped' },
          { tcRefId: '@MM-2118#1', status: 'passed' },
        ],
      });
      expect([plain, row0, row1].map((item) => item.executionStatus)).toEqual(['passed', 'skipped', 'passed']);
      expect(execution.status).toBe('completed');
    });

    it('rejects an idempotency key already used for a different execution', async () => {
      interruptedRun();
      ingestRepo.findOne.mockResolvedValue({ testRunId: 1, testRunExecutionId: 99,
        githubRunAttempt: 1, githubRunId: '555', sourceDigest: 'a'.repeat(64) });
      await expect(resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'a'.repeat(64), idempotencyKey: 'reused-key', workflowOutcome: 'failure', results: [],
      })).rejects.toThrow('Idempotency key belongs to a different GitHub ingest');
    });

    it('replays the same accepted attempt without changing results', async () => {
      const { plain, execution } = interruptedRun();
      plain.executionStatus = 'passed';
      execution.status = 'failed';
      execution.lastAcceptedGithubRunAttempt = 1;
      ingestRepo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        testRunExecutionId: 100, githubRunAttempt: 1, sourceDigest: 'd'.repeat(64),
      });
      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'd'.repeat(64), idempotencyKey: 'recovery-repeat', workflowOutcome: 'failure',
        results: [{ tcRefId: '@MM-2209', status: 'passed' }],
      });
      expect(itemRepo.save).not.toHaveBeenCalled();
      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('rejects a stale recovery callback after a newer GitHub attempt', async () => {
      const { execution } = interruptedRun();
      execution.lastAcceptedGithubRunAttempt = 2;
      await expect(resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '555', githubRunAttempt: 1,
        sourceDigest: 'e'.repeat(64), idempotencyKey: 'stale-recovery', workflowOutcome: 'failure', results: [],
      })).rejects.toThrow('Stale GitHub run attempt callback');
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it.each([100, 200])('accepts a late report for a timed-out build with current execution %s', async (currentExecutionId) => {
      const execution = mockExecution({ status: 'timed_out', finishedAt: FIXED_DATE, githubRunId: '999' });
      const run = mockRun({
        executionMode: 'automated', currentExecutionId, currentExecution: execution,
        status: currentExecutionId === 100 ? 'timed_out' : 'running',
        items: [mockItem({ snapshotTitle: 'Login works' } as any)],
      });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      executionRepo.findOne.mockResolvedValue(execution);
      ingestRepo.findOne.mockResolvedValue(null);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      itemRepo.save.mockImplementation(async (rows) => rows);
      itemRepo.find.mockResolvedValue(run.items);
      executionRepo.save.mockImplementation(async (value) => value);
      vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);

      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '999', idempotencyKey: 'late-timeout-report',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 100, status: 'completed' }));
      if (currentExecutionId === 100) {
        expect(runRepo.update).toHaveBeenCalledWith(1, expect.objectContaining({ status: 'completed' }));
      } else {
        expect(runRepo.update).not.toHaveBeenCalled();
        expect(run.status).toBe('running');
      }
    });

    it('keeps a cancelled build cancelled when a late report arrives', async () => {
      const execution = mockExecution({ status: 'cancelled', finishedAt: FIXED_DATE, githubRunId: '999' });
      const run = mockRun({
        executionMode: 'automated', currentExecutionId: 100, currentExecution: execution,
        status: 'cancelled',
        items: [mockItem({ snapshotTitle: 'Login works' } as any)],
      });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      executionRepo.findOne.mockResolvedValue(execution);
      ingestRepo.findOne.mockResolvedValue(null);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      itemRepo.save.mockImplementation(async (rows) => rows);
      itemRepo.find.mockResolvedValue(run.items);
      executionRepo.save.mockImplementation(async (value) => value);
      const publish = vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);

      await resultsIngestion.ingestGithubResults({
        runId: 1, executionId: 100, githubRunId: '999', idempotencyKey: 'late-cancel-report',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 100, status: 'cancelled' }));
      expect(publish).toHaveBeenCalledWith(run, execution, expect.anything(), 'cancelled', expect.anything());
    });

    it('rejects ingest that names neither an execution nor a GitHub run', async () => {
      const run = mockRun({
        executionMode: 'automated',
        currentExecution: mockExecution({ status: 'running' }),
        items: [mockItem({ snapshotTitle: 'Login works' } as any)],
      });
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      ingestRepo.findOne.mockResolvedValue(null);

      await expect(resultsIngestion.ingestGithubResults({
        runId: 1,
        idempotencyKey: 'no-identity',
        results: [{ title: 'Login works', status: 'passed' }],
      })).rejects.toThrow(/execution id or a GitHub run id/);
      expect(executionRepo.save).not.toHaveBeenCalled();
    });

    it('derives githubWorkflowUrl from githubRunId when ingest omits the URL', async () => {
      const execution = mockExecution({
        id: 100,
        status: 'pending',
        githubRunId: '999',
        githubWorkflowUrl: 'https://github.com/wrong/repo/actions/runs/111',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
      });
      const run = mockRun({
        executionMode: 'automated',
        status: 'pending',
        currentExecution: execution,
        items: [
          mockItem({ id: 10, snapshotTitle: 'Login works', executionStatus: 'not_executed' } as any),
        ],
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      ingestRepo.findOne.mockResolvedValue(null);
      executionRepo.findOne.mockImplementation(async ({ where }: any = {}) => {
        if (where?.githubRunId === '999') return execution;
        if (where?.id === execution.id) return execution;
        return mockExecution({ id: where?.id ?? execution.id, testRunId: where?.testRunId ?? 1 });
      });
      itemRepo.save.mockImplementation(async (rows) => rows);
      itemRepo.find.mockResolvedValue(run.items);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);
      executionRepo.save.mockImplementation(async (value: any) => value);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'url-derive',
        githubRunId: '999',
        results: [{ title: 'Login works', status: 'passed' }],
      });

      expect(executionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          githubRunId: '999',
          githubWorkflowUrl: 'https://github.com/testsaurus/qa-workflows/actions/runs/999',
        }),
      );
    });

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
      const publishGithubCheckSpy = vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);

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

      const result = await (resultsIngestion as any).ingestGithubJunitFile(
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
        mockItem({
          id: 10,
          testCaseId: 5,
          snapshotTitle: 'Login works',
          executionStatus: 'passed',
          snapshotStepsList: [{ index: 0, text: 'Given I log in' }],
        } as any),
      ]);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);
      const publishGithubCheckSpy = vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);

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
            status: 'passed',
            attachments: [
              { name: 'Screenshot', source: 'attachment.png', type: 'image/png' },
            ],
          },
        ],
      }));
      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      (ingest as any).qaReportsStorage = {
        getObjectBuffer: vi.fn().mockResolvedValue({ buffer: zipBuffer }),
      };

      const result = await (resultsIngestion as any).ingestGithubQaArtifact(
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
        stepIndex: 0,
        stepKey: 'given i log in#0',
      }));
      const savedItems = itemRepo.save.mock.calls.flatMap(([items]) => Array.isArray(items) ? items : [items]);
      expect(savedItems.find((item: any) => item.id === 10)?.stepStatuses).toEqual([
        expect.objectContaining({ index: 0, status: 'passed', stepKey: 'given i log in#0' }),
      ]);
      expect(publishGithubCheckSpy).toHaveBeenCalled();
      expect(result.status).toBe('completed');
    });

    it('replaces prior pipeline attachments when the same item is ingested again', async () => {
      const item = mockItem({
        id: 10,
        testCaseId: 5,
        tcRefId: 'TC-101',
        snapshotTitle: 'Login works',
        executionStatus: 'not_executed',
        snapshotStepsList: [{ index: 0, text: 'Given I log in' }],
        testCase: { title: 'Login works' } as any,
      });
      const run = mockRun({
        id: 1,
        executionMode: 'automated',
        status: 'pending',
        items: [item],
      } as any);

      const makeZip = async (attachmentName: string, pngName: string) => {
        const zip = new JSZip();
        zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="Login works" tcRefId="TC-101" time="1.2" />
  </testsuite>
</testsuites>`);
        zip.file(`allure/results/${pngName}`, Buffer.from('png-bytes'));
        zip.file('allure/results/test-result.json', JSON.stringify({
          name: 'Login works',
          labels: [{ name: 'tcRefId', value: 'TC-101' }],
          steps: [{
            name: 'Given I log in',
            status: 'passed',
            attachments: [{ name: attachmentName, source: pngName, type: 'image/png' }],
          }],
        }));
        return zip.generateAsync({ type: 'nodebuffer' });
      };

      runRepo.findOne.mockImplementation(async () => run);
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (items) => items);
      itemRepo.find.mockResolvedValue([{ ...item, executionStatus: 'passed' }]);
      ingestRepo.save.mockResolvedValueOnce({ id: 11 }).mockResolvedValueOnce({ id: 12 });
      artifactRepo.findOne.mockResolvedValue(null);
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);
      vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);
      (ingest as any).qaReportsStorage = {
        getObjectBuffer: vi.fn()
          .mockResolvedValueOnce({ buffer: await makeZip('First screenshot', 'first.png') })
          .mockResolvedValueOnce({ buffer: await makeZip('Second screenshot', 'second.png') }),
      };

      const priorArtifact = {
        id: 99,
        testRunItemId: 10,
        testRunIngestId: 11,
        storedName: 'test-runs/1/ingests/old-key/10/first.png',
        originalName: 'First screenshot',
        mimeType: 'image/png',
        size: 10,
      };
      artifactRepo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([priorArtifact]);

      await (resultsIngestion as any).ingestGithubQaArtifact({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'github-zip-attempt-1',
        githubRunId: '456',
        qaReportsArtifact: 'reports/a.zip',
        githubRunAttempt: 1,
        sourceDigest: 'digest-a',
      });
      await (resultsIngestion as any).ingestGithubQaArtifact({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'github-zip-attempt-2',
        githubRunId: '456',
        qaReportsArtifact: 'reports/b.zip',
        githubRunAttempt: 2,
        sourceDigest: 'digest-b',
      });

      expect(storage.delete).toHaveBeenCalledWith(priorArtifact.storedName);
      expect(artifactRepo.remove).toHaveBeenCalledWith(priorArtifact);
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunItemId: 10,
        originalName: 'Second screenshot',
      }));
    });

    it('routes parent-tagged outline attachments to the uniquely matched child item', async () => {
      const child0 = mockItem({
        id: 11,
        parentOutlineId: 10,
        outlineIdx: 0,
        tcRefId: 'TC-1642#0',
        snapshotTitle: 'Case Number text 1',
        snapshotStepsList: [{ index: 0, text: 'Given I verify the field' }],
      });
      const child1 = mockItem({
        id: 12,
        parentOutlineId: 10,
        outlineIdx: 1,
        tcRefId: 'TC-1642#1',
        snapshotTitle: 'Case Number numeric 10',
        snapshotStepsList: [{ index: 0, text: 'Given I verify the field' }],
      });
      const zip = new JSZip();
      zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites><testsuite name="suite">
  <testcase name="test_field_types[Case Number-text-1]" tcRefId="TC-1642#0" />
  <testcase name="test_field_types[Case Number-numeric-10]" tcRefId="TC-1642#1" />
</testsuite></testsuites>`);
      zip.file('allure/results/attachment.png', Buffer.from('png-bytes'));
      zip.file('allure/results/outline-result.json', JSON.stringify({
        name: 'Verify field types',
        labels: [{ name: 'tag', value: 'TC-1642' }],
        parameters: [
          { name: 'Field', value: 'Case Number' },
          { name: 'Type', value: 'numeric' },
          { name: 'Expected', value: '10' },
        ],
        steps: [{
          name: 'Given I verify the field',
          status: 'passed',
          attachments: [{ name: 'Screenshot', source: 'attachment.png', type: 'image/png' }],
        }],
      }));
      const parsed = await (parsers as any).parseReportsZip(await zip.generateAsync({ type: 'nodebuffer' }));
      artifactRepo.findOne.mockResolvedValue(null);
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);

      await (ingest as any).attachAllureArtifactsToRun(
        mockRun({ id: 1, items: [child0, child1] }),
        parsed.allureTasks,
        parsed.zipByBasename,
        'outline-attachment-test',
      );

      expect(parsed.allureTasks[0].outlineParameters).toEqual(['Case Number', 'numeric', '10']);
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunItemId: child1.id,
        stepIndex: 0,
        stepKey: 'given i verify the field#0',
      }));
      expect(artifactRepo.save).not.toHaveBeenCalledWith(expect.objectContaining({ testRunItemId: child0.id }));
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
        mockItem({
          id: 10,
          testCaseId: 5,
          snapshotTitle: 'Login works',
          executionStatus: 'passed',
          snapshotStepsList: [{ index: 0, text: 'Given I log in' }],
        } as any),
      ]);
      vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);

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
        steps: [{ name: 'Given I log in', status: 'passed' }],
        attachments: [
          { name: 'First screenshot', source: 'first.png', type: 'image/png' },
          { name: 'Second screenshot', source: 'second.png', type: 'image/png' },
        ],
      }));
      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });
      (ingest as any).qaReportsStorage = {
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
        executionId: 100,
        idempotencyKey: 'github-zip-retry',
        githubRunId: '789',
        githubWorkflowUrl: 'https://github.example/run/789',
        branch: 'main',
        commitSha: 'retry123',
        qaReportsArtifact: 'reports/github-run.zip',
      };

      await expect((resultsIngestion as any).ingestGithubQaArtifact(payload)).rejects.toThrow('artifact save failed');
      expect(ingestRepo.save).not.toHaveBeenCalled();

      const result = await (resultsIngestion as any).ingestGithubQaArtifact(payload);

      expect(ingestRepo.save).toHaveBeenCalledTimes(1);
      expect(artifactRepo.save.mock.calls.filter(([artifact]) => artifact.originalName === 'First screenshot')).toHaveLength(1);
      expect(artifactRepo.save.mock.calls.filter(([artifact]) => artifact.originalName === 'Second screenshot')).toHaveLength(2);
      expect(storage.upload.mock.calls.filter(([, key]) => String(key).includes('first.png'))).toHaveLength(1);
      expect(storage.upload.mock.calls.filter(([, key]) => String(key).includes('second.png'))).toHaveLength(2);
      const lastSavedItems = itemRepo.save.mock.calls.flatMap(([items]) => Array.isArray(items) ? items : [items]);
      const lastSavedItem = [...lastSavedItems].reverse().find((item: any) => item.id === 10);
      expect(lastSavedItem?.stepStatuses).toEqual([
        expect.objectContaining({ status: 'passed', stepKey: 'given i log in#0' }),
      ]);
      expect(result.id).toBe(1);
    });

    const outlineItems = () => {
      const parent = mockItem({
        id: 10,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotTitle: 'feed <fruit>',
        testCaseId: 5,
        executionStatus: 'not_executed',
      });
      const child0 = mockItem({
        id: 11,
        parentOutlineId: 10,
        outlineIdx: 0,
        tcRefId: 'POC-3#0',
        snapshotTitle: 'feed apple',
        testCaseId: 5,
        snapshotStepsList: [{ index: 0, text: 'Given I feed apple' }],
      });
      const child1 = mockItem({
        id: 12,
        parentOutlineId: 10,
        outlineIdx: 1,
        tcRefId: 'POC-3#1',
        snapshotTitle: 'feed banana',
        testCaseId: 5,
      });
      const child2 = mockItem({
        id: 13,
        parentOutlineId: 10,
        outlineIdx: 2,
        tcRefId: 'POC-3#2',
        snapshotTitle: 'feed cherry',
        testCaseId: 5,
      });
      return { parent, child0, child1, child2, items: [parent, child0, child1, child2] };
    };

    const stubOutlineIngest = (items: TestRunItem[]) => {
      const run = mockRun({
        executionMode: 'automated',
        status: 'pending',
        items,
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      executionRepo.findOne.mockImplementation(async (options: any) => {
        const where = options?.where ?? {};
        if (where.id != null && where.id !== run.currentExecution?.id) return null;
        return run.currentExecution;
      });
      ingestRepo.findOne.mockResolvedValue(null);
      itemRepo.save.mockImplementation(async (rows) => rows);
      itemRepo.find.mockResolvedValue(items);
      ingestRepo.save.mockResolvedValue({ id: 1 });
      vi.spyOn(ingest as any, 'publishGithubCheck').mockResolvedValue(undefined);
      return run;
    };

    it('ingests Allure ref-tagged failures when JUnit has no refs and scenario titles have changed', async () => {
      const items = [0, 1].map((index) => mockItem({
        id: 10 + index,
        testCaseId: 5 + index,
        tcRefId: `CASE-${index + 1}`,
        snapshotTitle: `Original scenario ${index}`,
        snapshotStepsList: [{ index: 0, text: 'When I submit' }],
      }));
      stubOutlineIngest(items);
      const zip = new JSZip();
      zip.file('reports/junit.xml', `<testsuite>
        <testcase name="test_unrelated_python_name"><failure message="failed" /></testcase>
        <testcase name="test_another_python_name"><failure message="failed" /></testcase>
      </testsuite>`);
      // Reverse order and use identical renamed titles: only refs identify the cases.
      for (const index of [1, 0]) {
        zip.file(`allure/${index}-result.json`, JSON.stringify({
          name: 'Renamed scenario',
          status: 'failed',
          start: 1000,
          stop: 2500,
          labels: [{ name: 'tag', value: `CASE-${index + 1}` }, { name: 'tag', value: 'HighPriority' }],
          statusDetails: { message: `Failure ${index}`, trace: `Trace ${index}` },
          steps: [{ name: 'When I submit', status: 'failed' }],
        }));
      }

      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'ref-tagged-failures' },
        { originalname: 'reports.zip', mimetype: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) } as Express.Multer.File,
      );

      expect(items.map((item) => item.executionStatus)).toEqual(['failed', 'failed']);
      expect(items.map((item) => item.errorLog)).toEqual(['Failure 0', 'Failure 1']);
      expect(items.map((item) => item.duration)).toEqual([1500, 1500]);
      expect(items.every((item) => item.stepStatuses?.[0]?.status === 'failed')).toBe(true);
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    });

    it('preserves JUnit outcomes for refs already reported and adds only missing Allure refs', () => {
      const results = (parsers as any).mergeAllureStepEvidence([
        { tcRefId: '@CASE-1', title: 'Old title', status: 'failed', errorLog: 'JUnit failure' },
      ], [
        { tcRefId: 'CASE-1', title: 'New title', status: 'passed', allureSteps: [] },
        { tcRefId: 'CASE-2', title: 'Another new title', status: 'failed', errorLog: 'Allure failure' },
        { title: 'No reliable identity', status: 'failed' },
      ]);

      expect(results).toEqual([
        expect.objectContaining({ tcRefId: '@CASE-1', status: 'failed', errorLog: 'JUnit failure' }),
        expect.objectContaining({ tcRefId: 'CASE-2', status: 'failed', errorLog: 'Allure failure' }),
      ]);
    });

    it('carries an Allure ref onto a legacy JUnit match without replacing the JUnit outcome', () => {
      const results = (parsers as any).mergeAllureStepEvidence([
        { title: 'Legacy title', status: 'failed' },
      ], [{ tcRefId: '@CASE-1', title: 'Legacy title', status: 'passed' }]);

      expect(results).toEqual([expect.objectContaining({ tcRefId: 'CASE-1', status: 'failed' })]);
    });

    it('does not add ambiguous Allure tags or parent-only outline refs as standalone results', async () => {
      const zip = new JSZip();
      zip.file('allure/ambiguous-result.json', JSON.stringify({
        name: 'Renamed scenario', status: 'failed',
        labels: [{ name: 'tag', value: 'CASE-1' }, { name: 'tag', value: 'CASE-2' }],
      }));
      zip.file('allure/outline-result.json', JSON.stringify({
        name: 'Outline scenario', status: 'failed',
        labels: [{ name: 'tag', value: 'CASE-3' }],
        parameters: [{ name: 'fruit', value: 'apple' }],
      }));

      const parsed = await (parsers as any).parseReportsZip(await zip.generateAsync({ type: 'nodebuffer' }));
      expect(parsed.junitResults).toEqual([]);
    });

    it('ignores nested Maestro JUnit XML files under allure_results inside reports zip', async () => {
      const zip = new JSZip();
      zip.file('nv_reports/junit/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="test_valid_phone_number_opens_the_enter_otp_page" tcRefId="@MART-826" time="204.8">
      <failure message="Maestro flow failed" />
    </testcase>
  </testsuite>
</testsuites>`);
      zip.file('nv_reports/allure_results/maestro/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="Test Suite" tests="1" failures="1">
    <testcase id="verify_otp_page_correct_phone" name="verify_otp_page_correct_phone" file="samples/mart/login/verify_otp_page_correct_phone.yaml">
      <failure>Assertion is false</failure>
    </testcase>
  </testsuite>
</testsuites>`);
      zip.file('nv_reports/allure_results/QAFM-HDFE-H-I-PS1_maestro/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="Test Suite" tests="1" failures="0">
    <testcase id="refresh_and_select_route_1ecf07e8" name="refresh_and_select_route_1ecf07e8" file="driver_app/.generated/refresh_and_select_route_1ecf07e8.yaml" />
  </testsuite>
</testsuites>`);

      const parsed = await (parsers as any).parseReportsZip(await zip.generateAsync({ type: 'nodebuffer' }));
      expect(parsed.junitResults).toHaveLength(1);
      expect(parsed.junitResults[0]).toEqual(expect.objectContaining({
        tcRefId: '@MART-826',
        status: 'failed',
      }));
    });

    const ingestOutlineZip = async (results: Array<Record<string, unknown>>) => {
      const zip = new JSZip();
      zip.file('reports/junit.xml', '<testsuite><testcase name="test_renamed_outline"><failure message="failed" /></testcase></testsuite>');
      results.forEach((result, index) => zip.file(`allure/${index}-result.json`, JSON.stringify(result)));
      zip.file('allure/evidence.txt', 'row evidence');
      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'outline-ref-results' },
        { originalname: 'reports.zip', mimetype: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) } as Express.Multer.File,
      );
    };

    it('ingests reordered explicit outline row refs independently of names and leaves missing rows skipped', async () => {
      const { items, parent, child0, child1, child2 } = outlineItems();
      stubOutlineIngest(items);
      await ingestOutlineZip([
        { name: 'Renamed outline', status: 'failed', labels: [{ name: 'tcRefId', value: '@POC-3#2' }] },
        { name: 'Renamed outline', status: 'passed', labels: [{ name: 'tag', value: 'POC-3#0' }] },
      ]);

      expect([child0, child1, child2].map((item) => item.executionStatus)).toEqual(['passed', 'skipped', 'failed']);
      expect(parent.executionStatus).toBe('completed');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    });

    it('does not apply an unselected outline row result to a selected sibling with the same title', async () => {
      const { parent, child1 } = outlineItems();
      child1.snapshotTitle = 'Same title';
      stubOutlineIngest([parent, child1]);
      await ingestOutlineZip([
        { name: 'Same title', status: 'failed', labels: [{ name: 'tcRefId', value: 'POC-3#0' }] },
      ]);

      expect(child1.executionStatus).toBe('skipped');
      expect(itemRepo.save.mock.calls.flatMap(([rows]) => Array.isArray(rows) ? rows : [rows])
        .some((item: TestRunItem) => item.tcRefId === 'POC-3#0')).toBe(false);
    });

    it('resolves parent-tagged Allure rows by frozen positional example values, including attachments', async () => {
      const { parent, child0, child1, child2 } = outlineItems();
      parent.snapshotSteps = { rawContent: `Scenario Outline: Old name <fruit>
  Given I feed <fruit>
  Examples:
    | fruit  | count |
    | banana | 2     |
    | cherry | 3     |
  Examples: more
    | fruit  | count |
    | apple  | 1     |` };
      // The unselected row must not be mistaken for either selected child.
      stubOutlineIngest([parent, child0, child2]);
      artifactRepo.findOne.mockResolvedValue(null);
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);
      await ingestOutlineZip([
        { name: 'New name', status: 'failed', labels: [{ name: 'tag', value: 'POC-3' }],
          parameters: [{ name: 'count', value: '1' }, { name: 'fruit', value: 'apple' }],
          attachments: [{ name: 'Evidence', source: 'evidence.txt', type: 'text/plain' }] },
        { name: 'New name', status: 'passed', labels: [{ name: 'tag', value: 'POC-3' }],
          parameters: [{ name: 'fruit', value: 'banana' }, { name: 'count', value: '2' }] },
        { name: 'New name', status: 'failed', labels: [{ name: 'tag', value: 'POC-3' }],
          parameters: [{ name: 'fruit', value: 'cherry' }, { name: 'count', value: '3' }] },
      ]);

      expect(child0.executionStatus).toBe('passed');
      expect(child2.executionStatus).toBe('failed');
      expect(child1.executionStatus).toBe('not_executed');
      expect(parent.executionStatus).toBe('completed');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({ testRunItemId: child2.id }));
    });

    it('does not guess between duplicate example rows even when only one is selected', async () => {
      const { parent, child1 } = outlineItems();
      parent.snapshotSteps = { rawContent: `Scenario Outline: row <fruit>
  Given I feed <fruit>
  Examples:
    | fruit |
    | apple |
    | apple |` };
      stubOutlineIngest([parent, child1]);
      await ingestOutlineZip([
        { name: 'Renamed row', status: 'failed', labels: [{ name: 'tag', value: 'POC-3' }],
          parameters: [{ name: 'fruit', value: 'apple' }] },
      ]);
      expect(child1.executionStatus).toBe('skipped');
    });

    const ingestJunitOnlyZip = async (junitXml: string, idempotencyKey: string) => {
      const zip = new JSZip();
      zip.file('reports/junit.xml', junitXml);
      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey },
        { originalname: 'reports.zip', mimetype: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) } as Express.Multer.File,
      );
    };
    const savedIngestPayloads = () => ingestRepo.save.mock.calls
      .map(([value]) => value as { driftedRefs?: string[] | null; unmatchedTitles?: string[] | null });

    it('attributes a single outline-row result to the plain item and records contract drift instead of a synthetic skip', async () => {
      const plain = mockItem({
        id: 20,
        testCaseId: 5,
        tcRefId: 'POC-4',
        snapshotTitle: 'Plain scenario',
        executionStatus: 'not_executed',
      });
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip(
        '<testsuite><testcase name="test_renamed_row" tcRefId="@POC-4#0"><failure message="row failed">row failed</failure></testcase></testsuite>',
        'drift-single-row',
      );

      // Counts parity with the GitHub JUnit check: the failed row IS the item's outcome.
      expect(plain.executionStatus).toBe('failed');
      expect(plain.errorLog).toContain('row failed');
      const drift = savedIngestPayloads().find((ingest) => Array.isArray(ingest.driftedRefs))?.driftedRefs ?? [];
      expect(drift.some((entry: string) => entry.startsWith('POC-4#0 -> POC-4:'))).toBe(true);
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    });

    it('does not launder multi-row drift into skips or overwrite the item with a single row', async () => {
      const plain = mockItem({
        id: 20,
        testCaseId: 5,
        tcRefId: 'POC-5',
        snapshotTitle: 'Plain scenario',
        executionStatus: 'not_executed',
      });
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip(
        '<testsuite>'
        + '<testcase name="test_row_a" tcRefId="@POC-5#0"><failure>rows failed</failure></testcase>'
        + '<testcase name="test_row_b" tcRefId="@POC-5#1"><failure>rows failed</failure></testcase>'
        + '</testsuite>',
        'drift-multi-row',
      );

      // Exactly one Testsaurus item exists; two rows reported for its ref cannot be
      // attributed without guessing, so the item stays unattributed and drift is listed.
      expect(plain.executionStatus).toBe('not_executed');
      const drift = savedIngestPayloads().find((ingest) => Array.isArray(ingest.driftedRefs))?.driftedRefs ?? [];
      expect(drift.some((entry: string) => entry.startsWith('POC-5#0:'))).toBe(true);
      expect(drift.some((entry: string) => entry.startsWith('POC-5#1:'))).toBe(true);
      // Unattributed failed evidence must keep the execution red (GitHub parity).
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
    });

    it('still synthesizes skipped when the report contains no evidence for the item ref at all', async () => {
      const plain = mockItem({
        id: 20,
        testCaseId: 5,
        tcRefId: 'POC-6',
        snapshotTitle: 'Plain scenario',
        executionStatus: 'not_executed',
      });
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip(
        '<testsuite><testcase name="test_other_scenario" tcRefId="@OTHER-9"><skipped /></testcase></testsuite>',
        'drift-no-evidence',
      );

      expect(plain.executionStatus).toBe('skipped');
      expect(savedIngestPayloads().some((ingest) => Array.isArray(ingest.driftedRefs))).toBe(false);
    });

    it('keeps an explicit pytest skip as skipped when the ref matches an item', async () => {
      const plain = mockItem({
        id: 20,
        testCaseId: 5,
        tcRefId: 'POC-8',
        snapshotTitle: 'Plain scenario',
        executionStatus: 'not_executed',
      });
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip(
        '<testsuite><testcase name="test_plain_scenario" tcRefId="@POC-8">'
        + '<skipped message="skipped by marker" /></testcase></testsuite>',
        'explicit-skip',
      );

      // A real runner/pytest skip must be reported as skipped, never reclassified.
      expect(plain.executionStatus).toBe('skipped');
      expect(savedIngestPayloads().some((ingest) => Array.isArray(ingest.driftedRefs))).toBe(false);
    });

    it('keeps the first attributed outcome when a drift row conflicts with an already matched result', async () => {
      const plain = mockItem({
        id: 20,
        testCaseId: 5,
        tcRefId: 'POC-7',
        snapshotTitle: 'Plain scenario',
        executionStatus: 'not_executed',
      });
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip(
        '<testsuite>'
        + '<testcase name="test_plain_scenario" tcRefId="@POC-7" time="1.0"></testcase>'
        + '<testcase name="test_renamed_row" tcRefId="@POC-7#0"><failure>row failed</failure></testcase>'
        + '</testsuite>',
        'drift-conflict',
      );

      // The verbatim plain result wins; the conflicting row is dropped as drift, not applied.
      expect(plain.executionStatus).toBe('passed');
      const drift = savedIngestPayloads().find((ingest) => Array.isArray(ingest.driftedRefs))?.driftedRefs ?? [];
      expect(drift.some((entry: string) => entry.startsWith('POC-7#0:') && entry.includes('conflicts'))).toBe(true);
    });

    it('contract: all-passed multi-row drift must keep execution red', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-5', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip('<testsuite><testcase name="a" tcRefId="@POC-5#0"/><testcase name="b" tcRefId="@POC-5#1"/></testsuite>', 'review-pass-drift');
      expect(plain.executionStatus).toBe('not_executed');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({status: 'failed'}));
    });

    it('contract: drift row before exact plain result must not lose failed evidence', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip('<testsuite><testcase name="row" tcRefId="@POC-7#0"><failure>failed</failure></testcase><testcase name="plain" tcRefId="@POC-7"/></testsuite>', 'review-reverse');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({status: 'failed'}));
    });

    it('contract: duplicate selected row tokens must not fall back by title', async () => {
      const row = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7#0', snapshotTitle: 'same title', executionStatus: 'not_executed'});
      stubOutlineIngest([row]);
      await ingestJunitOnlyZip('<testsuite><testcase name="same title" tcRefId="@POC-7#0"><failure>failed</failure></testcase><testcase name="same title" tcRefId="@POC-7#0"/></testsuite>', 'review-duplicates');
      expect(row.executionStatus).toBe('not_executed');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({status: 'failed'}));
    });

    it('contract: foreign identified result must not match title collision', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'same title', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      await ingestJunitOnlyZip('<testsuite><testcase name="same title" tcRefId="@OTHER-9"><failure>failed</failure></testcase></testsuite>', 'review-foreign');
      expect(plain.executionStatus).toBe('skipped');
    });

    it('keeps conflicting identity-less legacy claims unattributed instead of synthesizing a skip', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      await resultsIngestion.ingestGithubResults({runId: 1, executionId: 100, idempotencyKey: 'legacy-conflict', results: [
        {testCaseId: 5, title: 'Plain scenario', status: 'failed'},
        {testCaseId: 5, title: 'Plain scenario', status: 'passed'},
      ]});
      expect(plain.executionStatus).toBe('not_executed');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({status: 'failed'}));
    });

    it('contract: mixed failed error drift counts both unattributed results once', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      const prepared = await (ingest as any).prepareAutomatedIngest({runId: 1, executionId: 100, idempotencyKey: 'review-count', results: [{tcRefId: 'POC-7#0', status: 'failed'}, {tcRefId: 'POC-7#1', status: 'error'}, {tcRefId: 'POC-7#2', status: 'passed'}]});
      expect(prepared.driftedFailureCount).toBe(2);
      expect(prepared.summary.byExecutionStatus).toEqual({not_executed: 1});
    });

    it('contract: explicit skip on a child leaves siblings genuine synthetic skips', async () => {
      const {items, child0, child1, child2} = outlineItems();
      stubOutlineIngest(items);
      await ingestJunitOnlyZip('<testsuite><testcase name="row" tcRefId="@POC-3#1"><skipped/></testcase></testsuite>', 'review-child-skip');
      expect(child1.executionStatus).toBe('skipped');
      expect(child0.executionStatus).toBe('skipped');
      expect(child2.executionStatus).toBe('skipped');
    });

    it('contract: successful persisted ingest replay does not mutate or finalize again', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      stubOutlineIngest([plain]);
      const xml = '<testsuite><testcase name="row" tcRefId="@POC-7#0"><failure>failed</failure></testcase></testsuite>';
      await ingestJunitOnlyZip(xml, 'review-replay');
      ingestRepo.findOne.mockResolvedValue({id: 99, testRunId: 1, idempotencyKey: 'review-replay'});
      const saves = itemRepo.save.mock.calls.length;
      const executions = executionRepo.save.mock.calls.length;
      await ingestJunitOnlyZip(xml, 'review-replay');
      expect(itemRepo.save.mock.calls.length).toBe(saves);
      expect(executionRepo.save.mock.calls.length).toBe(executions);
      expect(ingestRepo.save).toHaveBeenCalledTimes(1);
    });

    it.each(['123', null])('contract: real mixed-status GitHub summary preserves counts with check id %s', async (githubCheckRunId) => {
      const items = ['A', 'B', 'C', 'D'].map((ref, index) => mockItem({id: index + 1, tcRefId: ref}));
      const run = stubOutlineIngest(items);
      (ingest as any).publishGithubCheck.mockRestore();
      run.currentExecution = mockExecution({commit: 'abc', githubActorUserId: 1, githubRepoOwner: 'owner', githubRepoName: 'repo', githubCheckRunId});
      executionRepo.findOne.mockResolvedValue(run.currentExecution);
      usersService.resolveGithubToken.mockResolvedValue('fake-token');
      const fakeFetch = vi.fn().mockResolvedValue({ok: true, json: async () => ({id: 123})});
      vi.stubGlobal('fetch', fakeFetch);
      try {
        await ingestJunitOnlyZip('<testsuite><testcase name="a" tcRefId="A"/><testcase name="b" tcRefId="B"><failure>fail</failure></testcase><testcase name="c" tcRefId="C"><skipped/></testcase><testcase name="d" tcRefId="D"><error>error</error></testcase></testsuite>', 'review-real-summary');
        const payload = JSON.parse(fakeFetch.mock.calls[0][1].body);
        expect(payload.conclusion).toBe('failure');
        expect(payload.completed_at).toBeTruthy();
        expect(fakeFetch.mock.calls[0][1].method).toBe(githubCheckRunId ? 'PATCH' : 'POST');
        expect(payload.output.summary).toBe('Selected: 4. Executed: 4/4. Passed: 1, Failed: 1, Errors: 1, Skipped: 1, Not executed: 0. Execution: failure.');
      } finally { vi.unstubAllGlobals(); }
    });

    it('contract: failed drift must be visible in actual GitHub summary', async () => {
      const plain = mockItem({id: 20, testCaseId: 5, tcRefId: 'POC-7', snapshotTitle: 'Plain scenario', executionStatus: 'not_executed'});
      const run = stubOutlineIngest([plain]);
      (ingest as any).publishGithubCheck.mockRestore();
      run.currentExecution = mockExecution({commit: 'abc', githubActorUserId: 1, githubRepoOwner: 'owner', githubRepoName: 'repo', githubCheckRunId: '123'});
      executionRepo.findOne.mockResolvedValue(run.currentExecution);
      usersService.resolveGithubToken.mockResolvedValue('fake-token');
      const fakeFetch = vi.fn().mockResolvedValue({ok: true, json: async () => ({id: 123})});
      vi.stubGlobal('fetch', fakeFetch);
      try {
        await ingestJunitOnlyZip('<testsuite><testcase name="a" tcRefId="POC-7#0"><failure>fail</failure></testcase><testcase name="b" tcRefId="POC-7#1"><failure>fail</failure></testcase></testsuite>', 'review-real-drift-summary');
        const payload = JSON.parse(fakeFetch.mock.calls[0][1].body);
        expect(payload.conclusion).toBe('failure');
        expect(payload.output.summary).toMatch(/drift|unattributed/i);
      } finally { vi.unstubAllGlobals(); }
    });

    it('maps exact duplicate/background step names by occurrence and leaves ambiguous or unknown evidence unreported', () => {
      const item = mockItem({
        snapshotStepsList: [
          { index: 0, text: 'When I click save' },
          { index: 1, text: 'When I click save' },
          { index: 2, text: 'Then I finish' },
          { index: 3, text: 'Then I wait' },
        ],
        snapshotBackground: 'Background:\n  Given I prepare',
        testCase: {
          folder: { background: 'Background:\n  Given I prepare changed after execution', parent: null },
        } as any,
      } as any);
      const evidence = [
        { name: 'Given I prepare', status: 'passed', path: ['Given I prepare'] },
        { name: 'When I click save', status: 'passed', path: ['When I click save'] },
        { name: 'When I click save', status: 'failed', path: ['When I click save'] },
        { name: 'Then I finish', status: 'broken', path: ['Then I finish'] },
        { name: 'Then I wait', status: 'unknown', path: ['Then I wait'] },
        { name: 'unmapped embedded detail', status: 'passed', path: ['When I call embedded case', 'unmapped embedded detail'] },
      ];

      const mapped = (parsers as any).mapAllureStepEvidence(item, evidence);

      expect(mapped.statuses.map((step: any) => [step.index, step.status])).toEqual([
        [0, 'passed'],
        [1, 'passed'],
        [2, 'failed'],
        [3, 'failed'],
        [4, 'error'],
      ]);
      expect(mapped.statuses[0].stepKey).toBe('given i prepare#0');
      expect(mapped.statuses[0].index).toBe(0); // background identity
      expect(mapped.statuses[1].stepKey).toBe('when i click save#0');
      expect(mapped.statuses[2].stepKey).toBe('when i click save#1');
      expect(mapped.statuses[3].allureStatus).toBe('broken');
      expect(mapped.statuses[4].allureStatus).toBe('unknown');
      expect(mapped.unmatched.map((step: any) => step.name)).toEqual(['unmapped embedded detail']);
    });

    it('maps legacy raw-content snapshots when the parsed step list is absent', () => {
      const item = mockItem({
        snapshotSteps: { rawContent: 'Scenario: Legacy snapshot\n  Given the saved step' },
        snapshotStepsList: null,
        snapshotBackground: 'Background:\n  Given frozen background',
        testCase: {
          content: 'Scenario: edited current case\n  Given a different step',
          folder: { background: 'Background:\n  Given changed background', parent: null },
        } as any,
      } as any);

      const mapped = (parsers as any).mapAllureStepEvidence(item, [
        { name: 'Given frozen background', status: 'passed', path: ['Given frozen background'] },
        { name: 'Given the saved step', status: 'failed', path: ['Given the saved step'] },
      ]);

      expect(mapped.statuses.map((step: any) => [step.index, step.status])).toEqual([
        [0, 'passed'],
        [1, 'failed'],
      ]);
      expect(mapped.unmatched).toEqual([]);
    });

    it('maps nested Allure evidence onto the displayed steps of an embedded scenario', () => {
      const item = mockItem({
        snapshotStepsList: [{ index: 0, text: 'When call("Save form")' }],
      } as any);
      const mapped = (parsers as any).mapAllureStepEvidence(
        item,
        [{ name: 'Given I submit the form', status: 'passed', path: ['When call("Save form")', 'Given I submit the form'] }],
        new Map([['save form', ['Given I submit the form']]]),
      );

      expect(mapped.statuses).toEqual([
        expect.objectContaining({ index: 0, status: 'passed', stepKey: 'given i submit the form#0' }),
      ]);
      expect(mapped.unmatched).toEqual([]);
    });

    it('reads a unique test-case reference tag from an Allure result without treating ordinary tags as identity', () => {
      expect((parsers as any).extractAllureIdentity({
        labels: [
          { name: 'tag', value: 'TC-31201' },
          { name: 'tag', value: 'web' },
          { name: 'tag', value: 'previous_cases' },
        ],
      })).toEqual({ tcRefId: 'TC-31201', testCaseId: undefined });
      expect((parsers as any).extractAllureIdentity({
        labels: [{ name: 'tag', value: 'P0' }, { name: 'tag', value: 'web' }],
      })).toEqual({ tcRefId: undefined, testCaseId: undefined });
    });

    it('associates parent Allure outline results by unique reported parameter values, not result order', () => {
      const junit = [
        { tcRefId: '@TC-1642#0', title: 'test_verify_field_types_have_correct_operators[Case Number-numeric-2]', status: 'passed' },
        { tcRefId: '@TC-1642#1', title: 'test_verify_field_types_have_correct_operators[Subject-text-4]', status: 'passed' },
      ];
      const allure = [
        { tcRefId: 'TC-1642', title: 'Verify field types have correct operators', outlineParameters: ['Subject', 'text', '4'], allureSteps: [{ name: 'step subject', status: 'passed', path: ['step subject'] }] },
        { tcRefId: 'TC-1642', title: 'Verify field types have correct operators', outlineParameters: ['Case Number', 'numeric', '2'], allureSteps: [{ name: 'step case number', status: 'failed', path: ['step case number'] }] },
      ];

      expect((parsers as any).mergeAllureStepEvidence(junit, allure).map((row: any) => row.allureSteps?.[0]?.name)).toEqual([
        'step case number',
        'step subject',
      ]);
    });

    it('leaves outline evidence unmatched when parameter values do not uniquely identify a JUnit child', () => {
      const junit = [
        { tcRefId: '@TC-1642#0', title: 'test_verify_field_types_have_correct_operators[Subject-text-4]', status: 'passed' },
        { tcRefId: '@TC-1642#1', title: 'test_verify_field_types_have_correct_operators[Subject-text-4]', status: 'passed' },
      ];
      const allure = [{
        tcRefId: 'TC-1642',
        title: 'Verify field types have correct operators',
        outlineParameters: ['Subject', 'text', '4'],
        allureSteps: [{ name: 'step subject', status: 'passed', path: ['step subject'] }],
      }];

      expect((parsers as any).mergeAllureStepEvidence(junit, allure).every((row: any) => !row.allureSteps)).toBe(true);
    });

    it('does not match outline parameter values by substring', () => {
      const junit = [
        { tcRefId: '@TC-1642#0', title: 'test_verify_field_types[Case-10]', status: 'passed' },
      ];
      const allure = [{
        tcRefId: 'TC-1642',
        title: 'Verify field types',
        outlineParameters: ['1'],
        allureSteps: [{ name: 'must remain unmatched', status: 'passed', path: ['must remain unmatched'] }],
      }];

      expect((parsers as any).mergeAllureStepEvidence(junit, allure)[0].allureSteps).toBeUndefined();
    });

    it('parses JUnit tcRefId from the testcase attribute', () => {
      const results = (parsers as any).parseJunitXml(Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="feed apple" tcRefId="@POC-3#0" time="0.2" />
  </testsuite>
</testsuites>`));

      expect(results).toEqual([expect.objectContaining({
        title: 'feed apple',
        tcRefId: '@POC-3#0',
        status: 'passed',
      })]);
    });

    it('keeps duplicate well-formed tcRefId rows instead of merging them', () => {
      const results = (parsers as any).parseJunitXml(Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="feed apple" tcRefId="@POC-3#0" time="0.2" />
    <testcase name="feed banana" tcRefId="@POC-3#0" time="0.1" />
  </testsuite>
</testsuites>`));

      expect(results).toHaveLength(2);
      expect(results.every((row: { tcRefId?: string }) => row.tcRefId === '@POC-3#0')).toBe(true);
    });

    it('keeps a nameless testcase when tcRefId is present', () => {
      const results = (parsers as any).parseJunitXml(Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase tcRefId="@POC-3#0" time="0.2" />
  </testsuite>
</testsuites>`));

      expect(results).toEqual([expect.objectContaining({
        tcRefId: '@POC-3#0',
        title: undefined,
        status: 'passed',
      })]);
    });

    it('writes a nameless JUnit tcRefId onto the exact selected child', async () => {
      const { items, child0, child1, child2 } = outlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'nameless-ref' },
        {
          originalname: 'junit.xml',
          mimetype: 'application/xml',
          buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase tcRefId="@POC-3#0" time="0.2" />
  </testsuite>
</testsuites>`),
        } as Express.Multer.File,
      );

      expect(child0.executionStatus).toBe('passed');
      expect(child1.executionStatus).toBe('skipped');
      expect(child2.executionStatus).toBe('skipped');
    });

    it('retains duplicate JUnit identities as unattributed without using their titles', async () => {
      const { items, child0, child1, child2 } = outlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'duplicate-junit' },
        {
          originalname: 'junit.xml',
          mimetype: 'application/xml',
          buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="feed apple" tcRefId="@POC-3#0" time="0.2" />
    <testcase name="feed banana" tcRefId="@POC-3#0" time="0.1">
      <failure message="boom">stack</failure>
    </testcase>
  </testsuite>
</testsuites>`),
        } as Express.Multer.File,
      );

      expect(child0.executionStatus).toBe('not_executed');
      expect(child1.executionStatus).toBe('skipped');
      expect(child2.executionStatus).toBe('skipped');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        diagnostics: expect.objectContaining({ unattributedResults: [
          expect.objectContaining({ status: 'passed', reason: 'duplicate_ref' }),
          expect.objectContaining({ status: 'failed', reason: 'duplicate_ref' }),
        ] }),
      }));
    });

    it('writes tcRefId=@POC-3#0 onto the exact selected child', async () => {
      const { items, child0, child1, child2 } = outlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'row-ref-1',
        results: [{ tcRefId: '@POC-3#0', title: 'feed cherry', status: 'passed' }],
      });

      expect(child0.executionStatus).toBe('passed');
      expect(child1.executionStatus).toBe('skipped');
      expect(child2.executionStatus).toBe('skipped');
    });

    it('does not fall through a row index mismatch to a title-matched sibling', async () => {
      const { parent, child1, child2 } = outlineItems();
      const selected = [parent, child1, child2];
      stubOutlineIngest(selected);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'idx-mismatch',
        results: [{ tcRefId: '@POC-3#0', title: 'feed banana', status: 'failed' }],
      });

      expect(child1.executionStatus).toBe('skipped');
      expect(child2.executionStatus).toBe('skipped');
      expect(itemRepo.save.mock.calls.some(([rows]) => Array.isArray(rows) && rows.some((row: TestRunItem) => row.tcRefId === 'POC-3#0'))).toBe(false);
    });

    it('retains a malformed explicit ref as failed evidence without title reassignment', async () => {
      const { items, child1 } = outlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'malformed-ref',
        results: [{ tcRefId: 'POC-3#bad', title: 'feed banana', status: 'failed' }],
      });

      expect(child1.executionStatus).toBe('skipped');
      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
      expect(ingestRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        diagnostics: expect.objectContaining({ unattributedResults: [expect.objectContaining({tcRefId: 'POC-3#bad', status: 'failed', reason: 'invalid_ref'})] }),
      }));
    });

    const subsetOutlineItems = () => {
      const parent = mockItem({
        id: 10,
        parentOutlineId: null,
        outlineIdx: null,
        tcRefId: null,
        snapshotTitle: 'feed <fruit>',
        testCaseId: 5,
        executionStatus: 'not_executed',
      });
      const child1 = mockItem({
        id: 12,
        parentOutlineId: 10,
        outlineIdx: 1,
        tcRefId: 'POC-3#1',
        snapshotTitle: 'feed banana',
        testCaseId: 5,
      });
      return { parent, child1, items: [parent, child1] };
    };

    it('ingests onto a 116 subset execution with only POC-3#1 selected', async () => {
      const { items, child1 } = subsetOutlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'subset-row-1',
        results: [{ tcRefId: '@POC-3#1', title: 'feed banana', status: 'passed' }],
      });

      expect(child1.executionStatus).toBe('passed');
      expect(itemRepo.create).not.toHaveBeenCalled();
    });

    it('treats an unselected row ref as index mismatch without creating a child', async () => {
      const { child1, items } = subsetOutlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'subset-unselected',
        results: [{ tcRefId: '@POC-3#0', title: 'feed banana', status: 'failed' }],
      });

      expect(child1.executionStatus).toBe('skipped');
      expect(items).toHaveLength(2);
      expect(itemRepo.create).not.toHaveBeenCalled();
    });

    it('skips the only selected child when no report matches it', async () => {
      const { child1, items } = subsetOutlineItems();
      stubOutlineIngest(items);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'subset-unreported',
        results: [{ title: 'some other test', status: 'passed' }],
      });

      expect(child1.executionStatus).toBe('skipped');
      expect(items).toHaveLength(2);
    });

    it('does not attach Allure artifacts through duplicate JUnit identities', async () => {
      const { items, child0, child2 } = outlineItems();
      stubOutlineIngest(items);

      const zip = new JSZip();
      zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="feed apple" tcRefId="@POC-3#0" time="0.2" />
    <testcase name="feed cherry" tcRefId="@POC-3#0" time="0.1" />
  </testsuite>
</testsuites>`);
      zip.file('allure/results/attachment.png', Buffer.from('png-bytes'));
      zip.file('allure/results/test-result.json', JSON.stringify({
        name: 'feed cherry',
        labels: [{ name: 'tcRefId', value: '@POC-3#0' }],
        attachments: [{ name: 'Screenshot', source: 'attachment.png', type: 'image/png' }],
      }));
      artifactRepo.findOne.mockResolvedValue(null);
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);

      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'duplicate-allure' },
        {
          originalname: 'reports.zip',
          mimetype: 'application/zip',
          buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        } as Express.Multer.File,
      );

      expect(child0.executionStatus).toBe('not_executed');
      expect(child2.executionStatus).toBe('skipped');
      expect(artifactRepo.save).not.toHaveBeenCalled();
      expect(storage.upload).not.toHaveBeenCalled();
    });

    it('ingests a multipart reports zip onto flattened children', async () => {
      const { items, child0, child1 } = outlineItems();
      stubOutlineIngest(items);

      const zip = new JSZip();
      zip.file('reports/junit.xml', `<?xml version="1.0" encoding="UTF-8"?>
<testsuites>
  <testsuite name="suite">
    <testcase name="feed apple" tcRefId="@POC-3#0" time="0.2" />
  </testsuite>
</testsuites>`);
      zip.file('allure/results/attachment.png', Buffer.from('png-bytes'));
      zip.file('allure/results/test-result.json', JSON.stringify({
        name: 'feed banana',
        labels: [{ name: 'tcRefId', value: '@POC-3#0' }],
        steps: [
          {
            name: 'Given I feed apple',
            status: 'failed',
            statusDetails: { message: 'expected apple' },
            attachments: [{ name: 'Screenshot', source: 'attachment.png', type: 'image/png' }],
          },
          { name: 'Then apple is visible', status: 'skipped' },
        ],
      }));
      child0.snapshotStepsList = [
        { index: 0, text: 'Given I feed apple' },
        { index: 1, text: 'Then apple is visible' },
      ];
      artifactRepo.findOne.mockResolvedValue(null);
      artifactRepo.save.mockImplementation(async (artifact) => artifact);
      storage.upload.mockResolvedValue(undefined);

      await resultsIngestion.ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'zip-row-1' },
        {
          originalname: 'reports.zip',
          mimetype: 'application/zip',
          buffer: await zip.generateAsync({ type: 'nodebuffer' }),
        } as Express.Multer.File,
      );

      expect(child0.executionStatus).toBe('passed');
      expect(child1.executionStatus).toBe('skipped');
      expect(child0.stepStatuses).toEqual([
        expect.objectContaining({ index: 0, status: 'failed', message: 'expected apple' }),
        expect.objectContaining({ index: 1, status: 'skipped' }),
      ]);
      expect(artifactRepo.save).toHaveBeenCalledWith(expect.objectContaining({
        testRunItemId: 11,
        originalName: 'Screenshot',
        stepIndex: 0,
        stepKey: 'given i feed apple#0',
      }));
    });

    it('leaves an unselected child absent instead of creating it', async () => {
      const { parent, child0, child1 } = outlineItems();
      const selected = [parent, child0, child1];
      stubOutlineIngest(selected);

      await resultsIngestion.ingestGithubResults({
        runId: 1,
        executionId: 100,
        idempotencyKey: 'unselected-row',
        results: [{ tcRefId: '@POC-3#2', title: 'feed cherry', status: 'passed' }],
      });

      expect(selected.map((item) => item.id)).toEqual([10, 11, 12]);
      expect(child0.executionStatus).toBe('skipped');
      expect(child1.executionStatus).toBe('skipped');
      expect(itemRepo.create).not.toHaveBeenCalled();
    });

    it('rejects invalid GitHub JUnit XML uploads', async () => {

      await expect((resultsIngestion as any).ingestGithubJunitFile(
        { runId: 1, executionId: 100, idempotencyKey: 'bad-github-xml' },
        {
          originalname: 'junit.xml',
          mimetype: 'application/xml',
          buffer: Buffer.from('<testsuites><testsuite><testcase></testsuite>'),
        },
      )).rejects.toThrow(BadRequestException);
    });
  });

  describe('outline execution membership', () => {
    const outlineSnapshot = {
      id: 50,
      testRunId: 1,
      testRunExecutionId: 100,
      testCaseId: 5,
      snapshotRefId: 'LOGIN',
      snapshotTitle: 'Login as <role>',
      snapshotSteps: {
        rawContent: [
          'Scenario Outline: Login as <role>',
          '  Given I am <role>',
          'Examples:',
          '  | role  |',
          '  | admin |',
          '  | user  |',
        ].join('\n'),
      },
      snapshotTags: [],
      snapshotFolderId: null,
    } as TestRunSnapshot;

    it('creates a missing parent before adding a row to an untriggered automated execution', async () => {
      em.findOne
        .mockResolvedValueOnce(mockRun({ executionMode: 'automated' }))
        .mockResolvedValueOnce(mockExecution());
      em.find.mockResolvedValueOnce([]).mockResolvedValueOnce([outlineSnapshot]);
      em.save
        .mockResolvedValueOnce(mockItem({
          id: 10,
          testRunSnapshotId: 50,
          testCaseId: 5,
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
        }))
        .mockResolvedValueOnce(mockItem({
          id: 11,
          testRunSnapshotId: 50,
          testCaseId: 5,
          parentOutlineId: 10,
          outlineIdx: 1,
          tcRefId: 'LOGIN#1',
        }));

      const result = await addOutlineExecutionItem.execute({ runId: 1, executionId: 100, rowRef: '@LOGIN#1' });

      expect(result).toEqual({ itemId: 11 });
      expect(em.create).toHaveBeenNthCalledWith(1, TestRunItem, expect.objectContaining({
        testRunSnapshotId: 50,
        parentOutlineId: null,
        tcRefId: null,
      }));
      expect(em.create).toHaveBeenNthCalledWith(2, TestRunItem, expect.objectContaining({
        parentOutlineId: 10,
        outlineIdx: 1,
        tcRefId: 'LOGIN#1',
      }));
    });

    it('rejects adding a row after dispatch without creating items', async () => {
      em.findOne
        .mockResolvedValueOnce(mockRun({ executionMode: 'automated' }))
        .mockResolvedValueOnce(mockExecution({ status: 'pending', startedAt: FIXED_DATE }));

      await expect(addOutlineExecutionItem.execute({ runId: 1, executionId: 100, rowRef: 'LOGIN#0' }))
        .rejects.toThrow('membership is frozen after dispatch');

      expect(em.find).not.toHaveBeenCalled();
      expect(em.save).not.toHaveBeenCalled();
    });

    it('rejects removing a row after dispatch without deleting it', async () => {
      em.findOne
        .mockResolvedValueOnce(mockRun({ executionMode: 'automated' }))
        .mockResolvedValueOnce(mockExecution({ status: 'completed', startedAt: FIXED_DATE }));

      await expect(removeOutlineExecutionItem.execute({ runId: 1, executionId: 100, itemId: 11 }))
        .rejects.toThrow('membership is frozen after dispatch');

      expect(em.delete).not.toHaveBeenCalled();
    });

    it('removes only a matching child from an untriggered automated execution', async () => {
      const child = mockItem({ id: 11, parentOutlineId: 10, outlineIdx: 1, tcRefId: 'LOGIN#1' });
      em.findOne
        .mockResolvedValueOnce(mockRun({ executionMode: 'automated' }))
        .mockResolvedValueOnce(mockExecution())
        .mockResolvedValueOnce(child);

      await removeOutlineExecutionItem.execute({ runId: 1, executionId: 100, itemId: 11 });

      expect(em.findOne).toHaveBeenNthCalledWith(3, TestRunItem, {
        where: { id: 11, testRunId: 1, testRunExecutionId: 100 },
      });
      expect(em.delete).toHaveBeenCalledWith(TestRunItem, { id: 11 });
    });
  });

  describe('addAutomationAssignments()', () => {
    const outlineContent = 'Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |\n    | guest |';
    const definition = (id: number, overrides: Record<string, unknown> = {}) => ({
      id, refId: `TC-${id}`, title: `Case ${id}`, content: `Scenario: case ${id}`, projectId: 10,
      isEmbedded: false, folderId: 1, folder: { id: 1, testSuiteId: 2 }, tags: [], ...overrides,
    });
    const twoJobLayout = (first: Array<{ testCaseId: number; rowIndexes?: number[] }>, second: Array<{ testCaseId: number; rowIndexes?: number[] }> = []) => {
      const layout = mockExecutionLayout(first) as any;
      layout.jobs[0] = { ...layout.jobs[0], id: 'job-a' };
      layout.jobs.push({ ...layout.jobs[0], id: 'job-b', name: 'Second', assignments: second });
      return layout;
    };
    const afterConfiguration = { testRunId: 1, version: 3 } as any;
    const arrange = (opts: {
      layout: any;
      configured: number[];
      cases: Array<Record<string, unknown>>;
      version?: number;
      outlineSelections?: any[];
      run?: Partial<TestRun>;
    }) => {
      const run = mockRun({ executionMode: 'automated', testSuiteId: 2, ...(opts.run ?? {}) } as any);
      em.findOne.mockImplementation(async (entity: any) => {
        if (entity === TestRun) return run;
        if (entity === TestRunAutomationConfig) {
          return { testRunId: 1, version: opts.version ?? 2, executionLayout: opts.layout, outlineSelections: opts.outlineSelections ?? [] };
        }
        return null;
      });
      em.find.mockImplementation(async (entity: any) =>
        entity === TestRunConfiguredTestCase
          ? opts.configured.map((testCaseId) => ({ testRunId: 1, testCaseId }))
          : opts.cases);
      vi.spyOn(planning, 'getAutomationConfiguration').mockResolvedValue(afterConfiguration);
    };
    const savedLayout = () => (em.update.mock.calls.find((call: any[]) => call[0] === TestRunAutomationConfig)![2] as any);
    const assignmentsOf = (layout: any, jobId: string) => layout.jobs.find((job: any) => job.id === jobId).assignments;

    it('adds a new case to the target job and the configured cases, and bumps the version', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)] });

      const result = await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }], expectedVersion: 2 } });

      expect(result).toEqual({ ...afterConfiguration, assignment: { addedTestCaseIds: [6], movedTestCaseIds: [], skippedTestCaseIds: [] } });
      const saved = savedLayout();
      expect(saved.version).toBe(3);
      expect(assignmentsOf(saved.executionLayout, 'job-b')).toEqual([{ testCaseId: 6 }]);
      expect(assignmentsOf(saved.executionLayout, 'job-a')).toEqual([{ testCaseId: 5 }]);
      expect(em.insert).toHaveBeenCalledWith(TestRunConfiguredTestCase, [{ testRunId: 1, testCaseId: 6 }]);
      expect(auditLog.log).toHaveBeenCalledWith('TestRun', 1, 10, 'updated', expect.anything(), expect.objectContaining({
        action: 'automation_assignments_added',
        jobId: 'job-b',
        addedTestCaseIds: [6],
        movedTestCaseIds: [],
        configurationVersion: { before: 2, after: 3 },
      }));
    });

    it('moves a case that is already on another job', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }, { testCaseId: 6 }]), configured: [5, 6], cases: [definition(5), definition(6)] });

      await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } });

      const saved = savedLayout();
      expect(assignmentsOf(saved.executionLayout, 'job-a')).toEqual([{ testCaseId: 5 }]);
      expect(assignmentsOf(saved.executionLayout, 'job-b')).toEqual([{ testCaseId: 6 }]);
      expect(em.insert).not.toHaveBeenCalled();
      expect(auditLog.log).toHaveBeenCalledWith('TestRun', 1, 10, 'updated', expect.anything(), expect.objectContaining({
        addedTestCaseIds: [],
        movedTestCaseIds: [6],
      }));
    });

    it('assigns only the requested outline row and records an outline selection', async () => {
      arrange({
        layout: twoJobLayout([{ testCaseId: 5 }]),
        configured: [5],
        cases: [definition(5), definition(6, { content: outlineContent })],
      });

      await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6, rowIndexes: [1] }] } });

      const saved = savedLayout();
      expect(saved.outlineSelections).toEqual([{ testCaseId: 6, rowIndexes: [1] }]);
      expect(assignmentsOf(saved.executionLayout, 'job-b')).toEqual([{ testCaseId: 6 }]);
    });

    it('with skipExisting, appends only unconfigured cases and leaves configured ones on their job', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)] });

      const result = await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 5 }, { testCaseId: 6 }], skipExisting: true } });

      const saved = savedLayout();
      expect(assignmentsOf(saved.executionLayout, 'job-a')).toEqual([{ testCaseId: 5 }]);
      expect(assignmentsOf(saved.executionLayout, 'job-b')).toEqual([{ testCaseId: 6 }]);
      expect(em.insert).toHaveBeenCalledWith(TestRunConfiguredTestCase, [{ testRunId: 1, testCaseId: 6 }]);
      expect(result.assignment).toEqual({ addedTestCaseIds: [6], movedTestCaseIds: [], skippedTestCaseIds: [5] });
      expect(auditLog.log).toHaveBeenCalledWith('TestRun', 1, 10, 'updated', expect.anything(), expect.objectContaining({ skippedTestCaseIds: [5] }));
    });

    it('with skipExisting, assigns a configured case that is on no job instead of skipping it', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5, 6], cases: [definition(5), definition(6)] });

      const result = await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 5 }, { testCaseId: 6 }], skipExisting: true } });

      const saved = savedLayout();
      expect(assignmentsOf(saved.executionLayout, 'job-a')).toEqual([{ testCaseId: 5 }]);
      expect(assignmentsOf(saved.executionLayout, 'job-b')).toEqual([{ testCaseId: 6 }]);
      expect(em.insert).not.toHaveBeenCalled();
      expect(result.assignment).toEqual({ addedTestCaseIds: [6], movedTestCaseIds: [], skippedTestCaseIds: [5] });
    });

    it('with skipExisting and every case on a job, writes nothing', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }, { testCaseId: 6 }]), configured: [5, 6], cases: [definition(5), definition(6)] });

      const result = await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 5 }, { testCaseId: 6 }], skipExisting: true } });

      expect(em.update).not.toHaveBeenCalled();
      expect(em.insert).not.toHaveBeenCalled();
      expect(auditLog.log).not.toHaveBeenCalled();
      expect(result.assignment).toEqual({ addedTestCaseIds: [], movedTestCaseIds: [], skippedTestCaseIds: [5, 6] });
    });

    it('with skipExisting, still rejects a stale expectedVersion', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5)], version: 4 });

      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 5 }], skipExisting: true, expectedVersion: 2 } }))
        .rejects.toThrow(ConflictException);
    });

    it('rejects a stale expectedVersion and accepts a request without one', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)], version: 4 });

      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }], expectedVersion: 2 } }))
        .rejects.toThrow(ConflictException);
      expect(em.update).not.toHaveBeenCalled();

      await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } });
      expect(savedLayout().version).toBe(5);
    });

    it('rejects an unknown job', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)] });

      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'nope', refs: [{ testCaseId: 6 }] } }))
        .rejects.toThrow(BadRequestException);
      expect(em.update).not.toHaveBeenCalled();
    });

    it('rejects a case from another suite and an embedded case', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6, { folder: { id: 9, testSuiteId: 99 } })] });
      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } }))
        .rejects.toThrow(BadRequestException);

      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6, { isEmbedded: true })] });
      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } }))
        .rejects.toThrow(BadRequestException);
      expect(em.update).not.toHaveBeenCalled();
    });

    it('rejects a missing case', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5)] });

      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } }))
        .rejects.toThrow(NotFoundException);
    });

    it('rejects a manual run', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)], run: { executionMode: 'manual' } });

      await expect(addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } }))
        .rejects.toThrow(BadRequestException);
    });

    it('does not create execution items', async () => {
      arrange({ layout: twoJobLayout([{ testCaseId: 5 }]), configured: [5], cases: [definition(5), definition(6)] });

      await addAutomationAssignments.execute({ id: 1, dto: { jobId: 'job-b', refs: [{ testCaseId: 6 }] } });

      const touchedItems = [...em.save.mock.calls, ...em.insert.mock.calls, ...em.update.mock.calls]
        .some((call: any[]) => call[0] === TestRunItem);
      expect(touchedItems).toBe(false);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('addItems()', () => {
    it('rejects direct membership changes for automated execution history', async () => {
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ executionMode: 'automated' }));

      await expect(addTestRunItems.execute({ testRunId: 1, testCaseIds: [6], actor: { id: 1, sub: 'auth0|1' } })).rejects.toThrow(
        'configured for the next execution',
      );

      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('skips test cases already in the run', async () => {
      const existingItem = mockItem({ testCaseId: 5 });
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ executionMode: 'manual', items: [existingItem] }));
      testCaseRepo.find.mockResolvedValue([
        { id: 5, projectId: 10, refId: 'REF-5', content: 'Scenario: five', tags: [] },
        { id: 6, projectId: 10, refId: 'REF-6', content: 'Scenario: six', tags: [] },
      ]);
      snapshotRepo.save.mockImplementation(async (rows: any[]) => rows.map((row, index) => ({ id: 50 + index, ...row })));
      itemRepo.save.mockImplementation(async (items: any) => items);
      const newItem = mockItem({ id: 2, testCaseId: 6, tcRefId: 'REF-6' });
      itemRepo.find
        .mockResolvedValueOnce([existingItem, newItem])
        .mockResolvedValueOnce([newItem]);

      const added = await addTestRunItems.execute({ testRunId: 1, testCaseIds: [5, 6] as any, actor: { id: null, sub: null } });

      expect(added).toHaveLength(1);
      expect(added[0].testCaseId).toBe(6);
    });

    it('returns no items when every case is already in the run', async () => {
      const existingItem = mockItem({ testCaseId: 5 });
      vi.spyOn(reader, 'findOne').mockResolvedValue(mockRun({ executionMode: 'manual', items: [existingItem] }));
      testCaseRepo.find.mockResolvedValue([{ id: 5, projectId: 10, refId: 'REF-5', content: 'Scenario: five', tags: [] }]);

      const added = await addTestRunItems.execute({ testRunId: 1, testCaseIds: [5] as any, actor: { id: null, sub: null } });

      expect(added).toEqual([]);
      expect(itemRepo.save).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when no items provided', async () => {
      await expect(addTestRunItems.execute({ testRunId: 1, testCaseIds: [] as any, actor: { id: null, sub: null } })).rejects.toThrow(BadRequestException);
    });

    it('reconciles manual run status after adding items', async () => {
      const run = mockRun({
        executionMode: 'manual',
        status: 'completed',
        currentExecution: mockExecution({ status: 'completed' }),
      } as any);
      vi.spyOn(reader, 'findOne').mockResolvedValue(run);
      runRepo.findOne.mockResolvedValue(run);
      executionRepo.findOne.mockResolvedValue(mockExecution({ status: 'completed' }));
      testCaseRepo.find.mockResolvedValue([{ id: 6, projectId: 10, refId: 'REF-6', content: 'Scenario: six', tags: [] }]);
      snapshotRepo.save.mockImplementation(async (rows: any[]) => rows.map((row, index) => ({ id: 60 + index, ...row })));
      itemRepo.save.mockImplementation(async (items: any) => items);
      itemRepo.find
        .mockResolvedValueOnce([mockItem({ id: 1, executionStatus: 'not_executed' })])
        .mockResolvedValueOnce([mockItem({ id: 2, testCaseId: 6, executionStatus: 'not_executed', testCase: { id: 6 } as any })]);

      await addTestRunItems.execute({ testRunId: 1, testCaseIds: [6] as any, actor: { id: null, sub: null } });

      expect(runRepo.update).toHaveBeenCalledWith(expect.any(Number), expect.objectContaining({ status: 'not_started' }));
    });
  });

  describe('removeItem()', () => {
    it('rejects removing a case from automated execution history', async () => {
      const run = mockRun({ executionMode: 'automated' });
      itemRepo.findOne.mockResolvedValue(mockItem({ testRun: run, artifacts: [] } as any));

      await expect(removeTestRunItem.execute({ itemId: 1, actor: { id: 1, sub: 'auth0|1' } })).rejects.toThrow(
        'execution history cannot be changed',
      );

      expect(itemRepo.remove).not.toHaveBeenCalled();
    });

    it.each([
      mockItem({
        id: 10,
        parentOutlineId: null,
        tcRefId: null,
        snapshotSteps: { rawContent: 'Scenario Outline: feed' },
      }),
      mockItem({ id: 11, parentOutlineId: 10, outlineIdx: 0, tcRefId: 'FEED#0' }),
    ])('rejects removing flattened outline structures individually', async (outlineItem) => {
      const run = mockRun({ executionMode: 'manual' });
      itemRepo.findOne.mockResolvedValue({ ...outlineItem, testRun: run, artifacts: [] });

      await expect(removeTestRunItem.execute({ itemId: outlineItem.id })).rejects.toThrow(
        'cannot be removed individually',
      );

      expect(itemRepo.remove).not.toHaveBeenCalled();
    });

    it('reconciles manual run status after removing an item', async () => {
      const run = mockRun({ executionMode: 'manual', status: 'completed' } as any);
      const item = mockItem({ id: 9, testRunId: 1, testCaseId: 5, testRun: run as any, artifacts: [] as any });
      itemRepo.findOne.mockResolvedValue(item);
      executionRepo.findOne.mockResolvedValue(mockExecution({ status: 'completed' }));
      itemRepo.remove.mockResolvedValue(undefined);
      itemRepo.find.mockResolvedValue([]);

      await removeTestRunItem.execute({ itemId: 9, actor: { id: null, sub: null } });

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

      const result = await starter.startNewExecution(1, { id: 7, sub: null });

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

    it('refuses to open an automated execution while a GitHub build is active', async () => {
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated', currentExecutionId: 100 }));
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunExecution) {
          return [mockExecution({
            id: 100,
            executionIndex: 2,
            status: 'ingesting',
            trigger: 'github',
            startedAt: FIXED_DATE,
            githubRunId: '9',
          })];
        }
        return [];
      });

      await expect(starter.startNewExecution(1, { id: 7, sub: null }, { trigger: 'github' })).rejects.toThrow(/already active/);
      expect(em.save).not.toHaveBeenCalled();
    });

    it('refuses to open an automated execution while a dispatch is still being reserved', async () => {
      em.findOne.mockResolvedValue(mockRun({ executionMode: 'automated' }));
      em.find.mockImplementation(async (entity: any) => {
        if (entity === TestRunExecution) {
          return [mockExecution({
            id: 80,
            executionIndex: 3,
            status: 'created',
            trigger: 'scheduled',
            startedAt: null,
            githubRunId: null,
          })];
        }
        return [];
      });

      await expect(starter.startNewExecution(1, { id: 7, sub: null }, { trigger: 'scheduled' })).rejects.toThrow(/already active/);
      expect(em.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the run does not exist', async () => {
      em.findOne.mockResolvedValue(null);

      await expect(starter.startNewExecution(999, { id: null, sub: null })).rejects.toThrow(NotFoundException);
    });
  });

  describe('listExecutions() / findExecution()', () => {
    it('returns the latest persisted diagnostics for each historical execution', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findAndCount.mockResolvedValue([[mockExecution({id: 100}), mockExecution({id: 90})], 2]);
      const historical = {driftedRefs: ['OLD#0: index_mismatch'], unattributedResults: [{tcRefId: 'OLD#0', title: null, status: 'failed', reason: 'index_mismatch'}]};
      ingestRepo.find.mockResolvedValue([
        {id: 3, testRunExecutionId: 100, diagnostics: {driftedRefs: [], unattributedResults: []}},
        {id: 2, testRunExecutionId: 100, diagnostics: historical},
        {id: 1, testRunExecutionId: 90, diagnostics: historical},
      ]);
      const response = await listTestRunExecutions.execute({ runId: 1 });
      expect(response.data[0].ingestDiagnostics).toEqual({driftedRefs: [], unattributedResults: []});
      expect(response.data[1].ingestDiagnostics).toEqual(historical);
    });

    it('keeps finalized execution diagnostics visible before the ingest record is persisted', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      const current = {driftedRefs: ['REF#0: index_mismatch'], unattributedResults: [{tcRefId: 'REF#0', title: null, status: 'failed' as const, reason: 'index_mismatch'}]};
      executionRepo.findOne.mockResolvedValue(mockExecution({status: 'failed', ingestDiagnostics: current}));
      ingestRepo.find.mockResolvedValue([{testRunExecutionId: 100, diagnostics: {driftedRefs: [], unattributedResults: []}}]);
      const response = await reader.findOne(1);
      expect(response.currentExecution.ingestDiagnostics).toEqual(current);
    });

    it('returns persisted drift through run detail and supports older ingest rows', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      ingestRepo.find.mockResolvedValue([{testRunExecutionId: 100, driftedRefs: ['REF#0 -> REF: contract drift']}]);
      const response = await reader.findOne(1);
      expect(response.currentExecution.ingestDiagnostics).toEqual({driftedRefs: ['REF#0 -> REF: contract drift'], unattributedResults: []});
      expect(ingestRepo.find).toHaveBeenCalledWith(expect.objectContaining({order: {createdAt: 'DESC', id: 'DESC'}}));
    });

    it('lists executions DESC with summaries and without items, default limit 5', async () => {
      runRepo.findOne.mockResolvedValue(mockRun());
      executionRepo.findAndCount.mockResolvedValue([
        [mockExecution({ id: 101, executionIndex: 2 }), mockExecution({ id: 100, executionIndex: 1 })],
        7,
      ]);
      itemRepo.find.mockResolvedValue([mockItem({ executionStatus: 'passed' })]);

      const result = await listTestRunExecutions.execute({ runId: 1, query: {} });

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

      await listTestRunExecutions.execute({ runId: 1, query: { index: 3 } });

      expect(executionRepo.findAndCount).toHaveBeenCalledWith(expect.objectContaining({
        where: { testRunId: 1, executionIndex: 3 },
      }));
    });

    it('findExecution returns the full execution with items and 404s across runs', async () => {
      runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      executionRepo.findOne.mockResolvedValueOnce(mockExecution({ id: 90 }));
      itemRepo.find.mockResolvedValue([mockItem({ testRunExecutionId: 90 })]);
      vi.spyOn(reader as any, 'attachExecutionPlan').mockResolvedValue(undefined);

      const execution = await getTestRunExecution.execute({ runId: 1, executionId: 90 });
      expect(execution.items).toHaveLength(1);
      expect(execution.summary).toBeDefined();

      executionRepo.findOne.mockResolvedValueOnce(null);
      await expect(getTestRunExecution.execute({ runId: 1, executionId: 999 })).rejects.toThrow(NotFoundException);
    });

    it('findExecution attaches executionPlan from snapshotted job plan YAML', async () => {
      const snapshottedYaml = `id: 5
name: TESTSAURUS-PLAN-POC
env:
  - NV_QA_TESTSAURUS_PLAN: "1"
  - NV_QA_AUTOMATION_MODE: api
branches:
  - branch_name: master
    job_configs:
      - name: P2 job
        phase: P2
        env:
          - NV_QA_TESTSAURUS_REFS: POC-3
      - name: P0 job
        phase: P0
        env:
          - NV_QA_TESTSAURUS_REFS: POC-1
`;
      runRepo.findOne.mockResolvedValue({ id: 1, projectId: 10 });
      executionRepo.findOne.mockResolvedValueOnce(mockExecution({
        id: 90,
        branch: 'master',
        jobPlanKey: 'TESTSAURUS-PLAN-POC',
        jobPlanYaml: snapshottedYaml,
      }));
      itemRepo.find.mockResolvedValue([]);
      vi.spyOn(reader as any, 'enrichExecutionPlan').mockResolvedValue({
        planKey: 'TESTSAURUS-PLAN-POC',
        branchName: 'master',
        requestedBranch: 'master',
        phased: true,
        phases: [
          { phase: 'P0', jobs: [{ name: 'P0 job', phase: 'P0', automationMode: 'api', compiledCaseCount: 1 }] },
          { phase: 'P2', jobs: [{ name: 'P2 job', phase: 'P2', automationMode: 'api', compiledCaseCount: 1 }] },
        ],
      });

      const execution = await getTestRunExecution.execute({ runId: 1, executionId: 90 });

      expect(execution.executionPlan?.phased).toBe(true);
      expect(execution.executionPlan?.phases.map((phase) => phase.phase)).toEqual(['P0', 'P2']);
    });
  });

  describe('ingest notification duration', () => {
    const summary = { total: 1, executed: 1, byExecutionStatus: { passed: 1 } };
    let notifyAfterIngest: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      notifyAfterIngest = vi.fn().mockResolvedValue(undefined);
      (ingest as any).testRunNotificationService = { notifyAfterIngest };
    });

    afterEach(() => {
      (ingest as any).testRunNotificationService = undefined;
    });

    function notifiedExecution(overrides: Partial<TestRunExecution> = {}) {
      return mockExecution({
        id: 100,
        status: 'completed',
        githubRunId: '555',
        githubRepoOwner: 'testsaurus',
        githubRepoName: 'qa-workflows',
        githubActorUserId: 7,
        startedAt: new Date('2026-01-01T10:00:00Z'),
        finishedAt: new Date('2026-01-01T10:12:00Z'),
        ...overrides,
      });
    }

    it('uses the dispatch span for attempt 1 and does not call GitHub', async () => {
      await (ingest as any).dispatchIngestNotification({
        run: mockRun({ id: 1 }),
        prepared: { execution: notifiedExecution(), summary, githubRunAttempt: 1 },
      });

      expect(githubService.getWorkflowRunAttempt).not.toHaveBeenCalled();
      expect(notifyAfterIngest).toHaveBeenCalledWith(
        1,
        100,
        summary,
        0,
        12 * 60 * 1000,
        undefined,
      );
    });

    it('uses GitHub run_started_at for a later attempt', async () => {
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRunAttempt.mockResolvedValue({
        runStartedAt: new Date('2026-01-02T09:50:00Z'),
      });

      await (ingest as any).dispatchIngestNotification({
        run: mockRun({ id: 1 }),
        prepared: {
          execution: notifiedExecution({ finishedAt: new Date('2026-01-02T10:05:00Z') }),
          summary,
          githubRunAttempt: 2,
        },
      });

      expect(githubService.getWorkflowRunAttempt).toHaveBeenCalledWith(
        'testsaurus',
        'qa-workflows',
        'github-pat',
        '555',
        2,
      );
      expect(notifyAfterIngest).toHaveBeenCalledWith(
        1,
        100,
        summary,
        0,
        15 * 60 * 1000,
        undefined,
      );
    });

    it('passes null when the GitHub attempt lookup fails', async () => {
      usersService.resolveGithubToken.mockResolvedValue('github-pat');
      githubService.getWorkflowRunAttempt.mockRejectedValue(new Error('github down'));

      await (ingest as any).dispatchIngestNotification({
        run: mockRun({ id: 1 }),
        prepared: {
          execution: notifiedExecution({ finishedAt: new Date('2026-01-02T10:05:00Z') }),
          summary,
          githubRunAttempt: 3,
        },
      });

      expect(notifyAfterIngest).toHaveBeenCalledWith(
        1,
        100,
        summary,
        0,
        null,
        undefined,
      );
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

      const result = await updateTestRunItemInRun.execute({ testRunId: 1, itemId: 9, dto: { executionStatus: 'passed' } as any, actor: { id: null, sub: null } });

      expect(executionRepo.save).toHaveBeenCalledWith(expect.objectContaining({ id: 90 }));
      expect(runRepo.update).not.toHaveBeenCalled();
      expect(result.execution).toEqual(expect.objectContaining({ id: 90, executionIndex: 1 }));
      expect(result.run.status).toBe('completed');
    });
  });
});
