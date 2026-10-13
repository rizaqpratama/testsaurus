import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairsService } from './automation-repairs.service';

describe('AutomationRepairsService', () => {
  let service: AutomationRepairsService;
  let githubService: { getWorkflowRunHeadSha: ReturnType<typeof vi.fn> };
  let settings: { get: ReturnType<typeof vi.fn> };
  let capturedValues: Record<string, unknown> | null;

  beforeEach(() => {
    const headSha = 'b'.repeat(40);
    githubService = { getWorkflowRunHeadSha: vi.fn().mockResolvedValue(headSha) };
    capturedValues = null;
    settings = { get: vi.fn().mockResolvedValue({ enabled: true, baseBranch: 'master', sourceMode: 'execution_commit' }) };

    const run = { id: 116, projectId: 1, executionMode: 'automated' };
    const execution = {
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
    const job = { id: 700, leaseToken: null, status: 'queued', sourceCommit: headSha };
    const queryBuilder = {
      insert: vi.fn().mockReturnThis(),
      values: vi.fn((values: Record<string, unknown>) => { capturedValues = values; return queryBuilder; }),
      orIgnore: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ identifiers: [{ id: 700 }] }),
    };
    const runs = { findOne: vi.fn().mockResolvedValue(run) };
    const executions = { findOne: vi.fn().mockResolvedValue(execution) };
    const items = { find: vi.fn().mockResolvedValue([item]) };
    const jobs = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      findOneByOrFail: vi.fn().mockResolvedValue(job),
      findOne: vi.fn().mockResolvedValue(job),
    };
    const events = {
      insert: vi.fn().mockResolvedValue(undefined),
      find: vi.fn().mockResolvedValue([]),
    };

    service = new AutomationRepairsService(
      {} as never,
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

    expect(githubService.getWorkflowRunHeadSha).toHaveBeenCalledWith(1, 'qa-cs---py', '37268418449', 7);
    expect(capturedValues?.sourceCommit).toBe('b'.repeat(40));
  });
  it('queues the latest branch without a failed execution SHA or GitHub lookup', async () => {
    settings.get.mockResolvedValue({ enabled: true, baseBranch: 'develop', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(capturedValues).toMatchObject({ sourceCommit: null, sourceBranch: 'develop', sourceMode: 'latest_branch' });
    expect(githubService.getWorkflowRunHeadSha).not.toHaveBeenCalled();
  });

  it('does not queue jobs for a disabled project', async () => {
    settings.get.mockResolvedValue({ enabled: false });
    await expect(service.createForExecution(116, 7, { executionId: 155, itemIds: [901] })).rejects.toThrow(/disabled/);
    expect(capturedValues).toBeNull();
  });
});
