import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairsService } from './automation-repairs.service';

describe('AutomationRepairsService', () => {
  let service: AutomationRepairsService;
  let githubService: { getWorkflowRunHeadSha: ReturnType<typeof vi.fn> };
  let settings: { get: ReturnType<typeof vi.fn>; recordWorker: ReturnType<typeof vi.fn> };
  let claimQuery: { andWhere: ReturnType<typeof vi.fn> };
  let job: Record<string, unknown>;
  let updateJob: ReturnType<typeof vi.fn>;
  let run: Record<string, unknown>;
  let execution: Record<string, unknown>;
  let capturedValues: Record<string, unknown> | null;

  beforeEach(() => {
    const headSha = 'b'.repeat(40);
    githubService = { getWorkflowRunHeadSha: vi.fn().mockResolvedValue(headSha) };
    capturedValues = null;
    settings = { get: vi.fn().mockResolvedValue({ enabled: true, baseBranch: 'master', sourceMode: 'execution_commit' }), recordWorker: vi.fn() };

    run = { id: 116, projectId: 1, executionMode: 'automated', repairAgentEnabled: true };
    execution = {
      id: 155,
      testRunId: 116,
      githubRepoOwner: 'ninja-van',
      githubRepoName: 'qa-cs---py',
      githubRunId: '37268418449',
      githubWorkflowFile: '.github/workflows/tests.yml',
      branch: 'master',
      commit: null,
      jobPlanYaml: 'plan: test',
    };
    const item = {
      id: 901,
      testRunId: 116,
      testRunExecutionId: 155,
      testCaseId: 44,
      tcRefId: 'TC-31202',
      snapshotTitle: 'A failed scenario',
      executionStatus: 'failed',
      snapshotStepsList: [],
      snapshotBackground: null,
      snapshotTags: [],
      errorLog: 'AssertionError',
      errorStack: null,
      stepStatuses: [],
      artifacts: [],
    };
    job = { id: 700, leaseToken: null, status: 'queued', sourceCommit: headSha };
    const queryBuilder = {
      insert: vi.fn().mockReturnThis(),
      values: vi.fn((values: Record<string, unknown>) => { capturedValues = values; return queryBuilder; }),
      orIgnore: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ identifiers: [{ id: 700 }] }),
    };
    const runs = { findOne: vi.fn().mockResolvedValue(run) };
    const executions = { findOne: vi.fn().mockResolvedValue(execution) };
    const items = { find: vi.fn().mockResolvedValue([item]) };
    updateJob = vi.fn().mockResolvedValue({ affected: 1 });
    const jobs = {
      findOneBy: vi.fn(async () => job),
      update: updateJob,
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      findOneByOrFail: vi.fn().mockResolvedValue(job),
      findOne: vi.fn().mockResolvedValue(job),
    };
    const events = {
      insert: vi.fn().mockResolvedValue(undefined),
      find: vi.fn().mockResolvedValue([]),
    };

    claimQuery = { setLock: vi.fn().mockReturnThis(), setOnLocked: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), getOne: vi.fn().mockResolvedValue(null) } as typeof claimQuery;
    service = new AutomationRepairsService(
      { transaction: vi.fn(async (callback) => callback({ getRepository: () => ({ createQueryBuilder: () => claimQuery }) })) } as never,
      githubService as never,
      runs as never,
      executions as never,
      items as never,
      jobs as never,
      events as never,
      settings as never,
    );
  });

  it('resolves a missing execution SHA from its linked Actions run and stores it on the job', async () => {
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });

    expect(githubService.getWorkflowRunHeadSha).toHaveBeenCalledWith(1, 'qa-cs---py', '37268418449', 7, 'ninja-van');
    expect(capturedValues?.sourceCommit).toBe('b'.repeat(40));
  });
  it('queues the latest branch without a failed execution SHA or GitHub lookup', async () => {
    settings.get.mockResolvedValue({ enabled: true, baseBranch: 'develop', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(capturedValues).toMatchObject({ sourceCommit: null, sourceBranch: 'develop', sourceMode: 'latest_branch' });
    expect(githubService.getWorkflowRunHeadSha).not.toHaveBeenCalled();
  });

  it('inherits a second repository and its main branch from the execution workflow', async () => {
    execution.githubRepoOwner = 'other-team'; execution.githubRepoName = 'qa-billing'; execution.branch = 'main';
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'other-team', repositoryName: 'qa-billing', sourceBranch: 'main' });
  });
  it('uses configured workflow context for a latest-branch execution with missing repository metadata', async () => {
    execution.githubRepoOwner = null; execution.githubRepoName = null; execution.branch = null;
    run.project = { githubRepoOwner: 'qa-team' };
    run.automationConfig = { branch: 'develop', workflow: { githubRepoName: 'qa-orders', workflowFile: 'orders.yml' } };
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'qa-team', repositoryName: 'qa-orders', sourceBranch: 'develop' });
  });
  it('preserves execution repository context after a workflow changes', async () => {
    run.project = { githubRepoOwner: 'new-team' };
    run.automationConfig = { branch: 'main', workflow: { githubRepoName: 'qa-new' } };
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'ninja-van', repositoryName: 'qa-cs---py', sourceBranch: 'master' });
  });
  it('does not guess the repository for a historical commit', async () => {
    execution.githubRepoOwner = null; execution.githubRepoName = null;
    await expect(service.createForExecution(116, 7, { executionId: 155, itemIds: [901] })).rejects.toThrow(/repository recorded/);
  });
  it('lets a general worker poll all workflow repositories', async () => {
    expect(await service.claim({ workerId: 'general-worker', allowedRepositories: [] })).toBeNull();
    expect(settings.recordWorker).toHaveBeenCalledWith('general-worker', null);
    expect(claimQuery.andWhere).toHaveBeenCalledWith(expect.stringContaining('r."repairAgentEnabled" = true'));
    expect(claimQuery.andWhere).toHaveBeenCalledWith('1=1', { repositories: undefined });
  });
  it('filters claims to an explicitly advertised repository list', async () => {
    await service.claim({ workerId: 'restricted-worker', allowedRepositories: ['QA-Team/qa-orders', 'other-team/qa-billing'] });
    expect(claimQuery.andWhere).toHaveBeenCalledWith(expect.stringContaining('IN (:...repositories)'), { repositories: ['qa-team/qa-orders', 'other-team/qa-billing'] });
  });
  it('preserves the capability of a legacy single-repository worker', async () => {
    await service.claim({ workerId: 'legacy-worker', allowedRepository: 'ninja-van/qa-cs---py' });
    expect(settings.recordWorker).toHaveBeenCalledWith('legacy-worker', ['ninja-van/qa-cs---py']);
  });
  it('rejects malformed worker repository capabilities before querying jobs', async () => {
    await expect(service.claim({ workerId: 'worker', allowedRepositories: ['https://example.com/repo'] })).rejects.toThrow(/Invalid worker/);
    expect(settings.recordWorker).not.toHaveBeenCalled();
  });
  it('cancels an active repair on heartbeat after its run opts out', async () => {
    run.repairAgentEnabled = false;
    Object.assign(job, { status: 'running', testRunId: 116, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60_000) });
    await expect(service.heartbeat(700, { leaseToken: 'lease', phase: 'investigating' })).rejects.toThrow(/turned off/);
    expect(updateJob).toHaveBeenCalledWith({ id: 700, leaseToken: 'lease' }, expect.objectContaining({ status: 'cancelled', leaseToken: null }));
  });

  it('rejects repairs until the run explicitly opts in', async () => {
    run.repairAgentEnabled = false;
    await expect(service.createForExecution(116, 7, { executionId: 155, itemIds: [901] })).rejects.toThrow(/off for this test run/);
    expect(capturedValues).toBeNull();
  });

});
