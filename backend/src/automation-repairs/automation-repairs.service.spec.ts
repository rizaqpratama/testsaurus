import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { newRepairBuild, type AutomationRepairTriage } from '@testsaurus/shared';
import { AutomationRepairsService } from './automation-repairs.service';

const repairTriage: AutomationRepairTriage = { baselineState: 'defect_present', cause: 'automation_defect', repeatability: 'unknown', action: 'repair', confidence: 'high', reasoning: 'The selector does not match the recorded DOM', evidence: ['TC-1: selector mismatch'], limitations: [] };

describe('AutomationRepairsService', () => {
  let service: AutomationRepairsService;
  let githubService: { getWorkflowRunHeadSha: ReturnType<typeof vi.fn> };
  let settings: { get: ReturnType<typeof vi.fn>; recordWorker: ReturnType<typeof vi.fn> };
  let claimQuery: { andWhere: ReturnType<typeof vi.fn> };
  let job: Record<string, unknown>;
  let items: { find: ReturnType<typeof vi.fn> };
  let updateJob: Mock;
  let run: Record<string, unknown>;
  let execution: Record<string, unknown>;
  let jobs: Record<string, Mock>;
  let events: Record<string, Mock>;
  let attempts: Record<string, Mock>;
  let assignment: { projectIds: number[]; repositories: string[] | null };
  let claimJobs: Record<string, Mock>;
  let transactionQuery: Mock;
  let capturedValues: Record<string, unknown> | null;

  beforeEach(() => {
    const headSha = 'b'.repeat(40);
    githubService = { getWorkflowRunHeadSha: vi.fn().mockResolvedValue(headSha) };
    capturedValues = null;
    assignment = { projectIds: [1], repositories: null };
    settings = { get: vi.fn().mockResolvedValue({ enabled: true, baseBranch: 'master', sourceMode: 'execution_commit' }), recordWorker: vi.fn() };

    run = { id: 116, projectId: 1, executionMode: 'automated', repairAgentEnabled: true };
    execution = {
      id: 155, status: 'failed', finishedAt: new Date(), repairReportsReadyAt: new Date(),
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
    job = { id: 700, leaseToken: null, status: 'queued', sourceCommit: headSha, triage: repairTriage };
    const queryBuilder = {
      insert: vi.fn().mockReturnThis(),
      values: vi.fn((values: Record<string, unknown>) => { capturedValues = values; return queryBuilder; }),
      orIgnore: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue({ identifiers: [{ id: 700 }] }),
    };
    const runs = { findOne: vi.fn().mockResolvedValue(run) };
    const executions = { findOne: vi.fn().mockResolvedValue(execution) };
    items = { find: vi.fn().mockResolvedValue([item]) };
    updateJob = vi.fn().mockResolvedValue({ affected: 1 });
    jobs = {
      findOneBy: vi.fn(async () => ({ ...job })),
      update: updateJob,
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      findOneByOrFail: vi.fn().mockResolvedValue(job),
      findOne: vi.fn(async (options) => options?.where?.id ? job : null),
    };
    events = {
      insert: vi.fn().mockResolvedValue(undefined),
      find: vi.fn().mockResolvedValue([]),
    };

    claimQuery = { setLock: vi.fn().mockReturnThis(), setOnLocked: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), addOrderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), getOne: vi.fn().mockResolvedValue(null) } as typeof claimQuery;
    attempts = { find: vi.fn().mockResolvedValue([]), findOne: vi.fn().mockResolvedValue(null), update: vi.fn(), insert: vi.fn() };
    claimJobs = { createQueryBuilder: vi.fn(() => claimQuery), save: vi.fn(async (value) => value) };
    transactionQuery = vi.fn(async (sql: string) => sql.startsWith('SELECT id FROM test_run_executions') ? [{ id: 155 }] : []);
    service = new AutomationRepairsService(
      { query: (...args: unknown[]) => transactionQuery(...args), transaction: vi.fn(async (callback) => callback({ query: transactionQuery, getRepository: (entity: unknown) => entity === AutomationRepairJob ? { ...claimJobs, ...jobs, createQueryBuilder: (...args: unknown[]) => args[0] === 'job' ? claimQuery : jobs.createQueryBuilder() } : entity === AutomationRepairAttempt ? attempts : events })) } as never,
      githubService as never,
      runs as never,
      executions as never,
      items as never,
      jobs as never,
      events as never,
      settings as never,
      { assignment: vi.fn(() => assignment), assertJob: vi.fn() } as never,
      attempts as never,
    );
  });

  it('keeps historical stored traces out of ordinary report responses', async () => {
    Object.assign(job,{testRunId:116,failures:[]});
    attempts.find.mockResolvedValue([{attemptNumber:1,runtimeMetadata:{requestedModel:'composer-2.5',debugTrace:{promptPreview:'PRIVATE LEGACY TRACE'}},patchDiff:'internal'}]);
    const report=await service.getForRun(116,700);
    expect(report.attempts[0].runtimeMetadata).toEqual({requestedModel:'composer-2.5'});
    expect(report.attempts[0]).not.toHaveProperty('patchDiff');
    expect(JSON.stringify(report)).not.toContain('PRIVATE LEGACY TRACE');
  });

  describe('QA-requested fix and draft PR', () => {
    function reviewedJob() {
      const state = newRepairBuild([901]);
      state.batches[0].findings = [{ itemId: 901, triage: repairTriage }];
      state.batches[0].triageAttempt = 1;
      state.batches[0].triageUsage = { triage: { inputTokens: 100, cachedInputTokens: 0, outputTokens: 10 } };
      Object.assign(job, { protocolVersion: 2, testRunId: 116, projectId: 1, status: 'triaged', failures: [{ itemId: 901, refId: 'TC-1', title: 'Login' }], buildState: state });
      (claimQuery as any).getOne.mockResolvedValue(job);
      settings.get.mockResolvedValue({ publishingConfigured: true });
      return state;
    }
    it('queues one requested repair pass, preserving the review snapshot and its usage', async () => {
      const before = reviewedJob();
      expect(await service.requestFixForRun(116,700)).toBe(true);
      const saved = (claimJobs.save as Mock).mock.calls[0][0];
      expect(saved).toMatchObject({ status: 'queued', publicationStatus: 'off', publicationRequestedAt: expect.any(Date), buildState: { stage: 'repair', revision: 1 } });
      expect(saved.buildState.reviewedBatches).toEqual(before.batches);
      expect(saved.buildState.batches[0].findings).toEqual([]);
      const requestedAt = saved.publicationRequestedAt;
      expect(await service.requestFixForRun(116,700)).toBe(true);
      expect(claimJobs.save).toHaveBeenCalledTimes(1);
      expect(job.publicationRequestedAt).toBe(requestedAt);
    });
    it.each([
      { cause: 'api_or_application', action: 'investigate' },
      { cause: 'environment', action: 'retry' },
      { baselineState: 'already_fixed', action: 'already_fixed' },
      { confidence: 'medium' },
      { repeatability: 'suspected_intermittent' },
    ] as Partial<AutomationRepairTriage>[])('rejects an empty preparation request for ineligible findings %j without changing the review', async (finding) => {
      const state=reviewedJob();
      state.batches[0].findings[0].triage={...repairTriage,...finding};
      const before=structuredClone(job);
      await expect(service.requestFixForRun(116,700)).rejects.toThrow('No automation fix was recommended');
      expect(job).toEqual(before);
      expect(claimJobs.save).not.toHaveBeenCalled();
      expect(settings.get).not.toHaveBeenCalled();
    });
    it('does not allow a request before the summary is complete or when publishing is unavailable', async () => {
      reviewedJob(); job.status = 'running';
      await expect(service.requestFixForRun(116,700)).rejects.toThrow(/complete investigation summary/);
      job.status = 'triaged'; settings.get.mockResolvedValue({ publishingConfigured: false });
      await expect(service.requestFixForRun(116,700)).rejects.toThrow(/not configured/);
      settings.get.mockResolvedValue({ publishingConfigured: true }); run.repairAgentEnabled = false;
      await expect(service.requestFixForRun(116,700)).rejects.toThrow(/off for this test run/);
      expect(claimJobs.save).not.toHaveBeenCalled();
    });
    it('leaves existing prepared patches on the publication path', async () => {
      reviewedJob(); job.status = 'patch_ready';
      expect(await service.requestFixForRun(116,700)).toBe(false);
      expect(claimJobs.save).not.toHaveBeenCalled();
    });
  });


  function runningForTriage() {
    Object.assign(job, { status: 'running', projectId: 1, testRunId: 116, attemptCount: 1, triage: null, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60000) });
  }
  it('stops an already-fixed baseline even when the model requests repair', async () => {
    runningForTriage();
    const decision = await service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, baselineState: 'already_fixed' } });
    expect(decision).toMatchObject({ decision: 'stop', triage: { action: 'already_fixed' } });
    expect(updateJob.mock.calls[0][1]).toMatchObject({ status: 'triaged', publicationStatus: 'off', leaseToken: null });
  });
  it('requires confirmation that the defect remains in the selected baseline', async () => {
    runningForTriage();
    expect(await service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, baselineState: 'unknown' } })).toMatchObject({ decision: 'stop', triage: { action: 'investigate' } });
  });
  it('limits automatic expired-lease recovery within the existing job', async () => {
    Object.assign(job, { status: 'running', attemptCount: 3, recoveryCount: 2 });
    attempts.findOne.mockResolvedValue({ runtimeMetadata: { executions: [
      { id: 'expired', phase: 'triage', batch: 0, sequence: 1, provider: 'cursor', requestedModel: 'composer-2.5', status: 'started', startedAt: '2026-10-20T00:00:00.000Z', usage: null },
    ] } });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    expect(await service.claim({ workerId: 'worker' })).toBeNull();
    expect(claimJobs.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', publicationStatus: 'off', leaseToken: null }));
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 3 }, expect.objectContaining({ runtimeMetadata: expect.objectContaining({ executions: [expect.objectContaining({ status: 'interrupted', usage: null })] }) }));
    expect(attempts.insert).not.toHaveBeenCalled();
  });
  it('supports a job-specific failing commit and separate PR base without changing project defaults', async () => {
    settings.get.mockResolvedValue({ baseBranch: 'master', sourceMode: 'latest_branch' });
    execution.commit = 'd'.repeat(40);
    await service.createForExecution(116, 5, { executionId: 155, sourceMode: 'execution_commit', baseBranch: 'codex/repair-check' });
    expect(capturedValues).toMatchObject({ sourceMode: 'execution_commit', sourceCommit: 'd'.repeat(40), sourceBranch: 'codex/repair-check' });
  });
  it('records retry reasoning and finishes without a patch or publication', async () => {
    runningForTriage();
    const triage = { ...repairTriage, cause: 'environment' as const, repeatability: 'suspected_intermittent' as const, action: 'retry' as const };
    expect(await service.submitTriage(700, { leaseToken: 'lease', triage })).toMatchObject({ decision: 'stop', triage: { action: 'retry' } });
    expect(updateJob).toHaveBeenCalledWith(expect.objectContaining({ leaseToken: 'lease', triage: expect.objectContaining({ _type: 'isNull' }) }), expect.objectContaining({ status: 'triaged', publicationStatus: 'off', leaseToken: null }));
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 1 }, expect.objectContaining({ status: 'triaged', result: expect.objectContaining({ changedPaths: [], triage: expect.objectContaining({ action: 'retry' }) }) }));
    expect(githubService.getWorkflowRunHeadSha).not.toHaveBeenCalled();
  });
  it.each(['api_or_application', 'environment', 'test_data', 'unknown'] as const)('blocks a repair recommendation for cause %s', async (cause) => {
    runningForTriage();
    expect(await service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, cause } })).toMatchObject({ decision: 'stop', triage: { action: 'investigate' } });
  });
  it('authorizes code repair only after a supported automation diagnosis', async () => {
    runningForTriage();
    expect(await service.submitTriage(700, { leaseToken: 'lease', triage: repairTriage, sessionId: 'triage-session' })).toMatchObject({ decision: 'repair' });
    expect(updateJob.mock.calls[0][1]).not.toHaveProperty('leaseToken');
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 1 }, expect.objectContaining({ sessionId: 'triage-session', phase: 'investigating' }));
  });
  it('rejects a patch when code inspection contradicts the automation diagnosis', async () => {
    runningForTriage(); job.triage = repairTriage;
    await expect(service.complete(700, { leaseToken: 'lease', status: 'patch_ready', diagnosis: 'Application bug', patchDiff: 'patch', proposedClassification: 'suspected_application_bug' })).rejects.toThrow(/still identify an automation defect/);
    expect(updateJob).not.toHaveBeenCalled();
  });
  it('rejects a stale triage submission without recording a decision', async () => {
    runningForTriage(); updateJob.mockResolvedValue({ affected: 0 });
    await expect(service.submitTriage(700, { leaseToken: 'lease', triage: repairTriage })).rejects.toThrow(/lost its worker lease/);
    expect(attempts.update).not.toHaveBeenCalled();
  });
  it('rejects malformed triage reports', async () => {
    runningForTriage();
    await expect(service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, reasoning: '' } })).rejects.toThrow(/Invalid triage/);
    expect(updateJob).not.toHaveBeenCalled();
  });
  it('blocks code-edit phases before the read-only classification', async () => {
    runningForTriage();
    await expect(service.heartbeat(700, { leaseToken: 'lease', phase: 'proposing_patch' })).rejects.toThrow(/triage/);
    expect(updateJob).not.toHaveBeenCalled();
  });
  it('blocks patch submission before classification even if a worker bypasses the phase gate', async () => {
    runningForTriage();
    await expect(service.complete(700, { leaseToken: 'lease', status: 'patch_ready', diagnosis: 'fix', patchDiff: 'patch' })).rejects.toThrow(/Triage/);
    expect(updateJob).not.toHaveBeenCalled();
  });

  it('resolves a missing execution SHA from its linked Actions run and stores it on the job', async () => {
    await service.createForExecution(116, 7, { executionId: 155 });

    expect(githubService.getWorkflowRunHeadSha).toHaveBeenCalledWith(1, 'qa-cs---py', '37268418449', 7, 'ninja-van');
    expect(capturedValues?.sourceCommit).toBe('b'.repeat(40));
  });
  it('queues the latest branch without a failed execution SHA or GitHub lookup', async () => {
    settings.get.mockResolvedValue({ enabled: true, baseBranch: 'develop', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155 });
    expect(capturedValues).toMatchObject({ sourceCommit: null, sourceBranch: 'develop', sourceMode: 'latest_branch' });
    expect(githubService.getWorkflowRunHeadSha).not.toHaveBeenCalled();
  });

  it('inherits a second repository and its main branch from the execution workflow', async () => {
    execution.githubRepoOwner = 'other-team'; execution.githubRepoName = 'qa-billing'; execution.branch = 'main';
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155 });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'other-team', repositoryName: 'qa-billing', sourceBranch: 'main' });
  });
  it('uses configured workflow context for a latest-branch execution with missing repository metadata', async () => {
    execution.githubRepoOwner = null; execution.githubRepoName = null; execution.branch = null;
    run.project = { githubRepoOwner: 'qa-team' };
    run.automationConfig = { branch: 'develop', workflow: { githubRepoName: 'qa-orders', workflowFile: 'orders.yml' } };
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155 });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'qa-team', repositoryName: 'qa-orders', sourceBranch: 'develop' });
  });
  it('preserves execution repository context after a workflow changes', async () => {
    run.project = { githubRepoOwner: 'new-team' };
    run.automationConfig = { branch: 'main', workflow: { githubRepoName: 'qa-new' } };
    settings.get.mockResolvedValue({ enabled: true, baseBranch: '', sourceMode: 'latest_branch' });
    await service.createForExecution(116, 7, { executionId: 155 });
    expect(capturedValues).toMatchObject({ repositoryOwner: 'ninja-van', repositoryName: 'qa-cs---py', sourceBranch: 'master' });
  });
  it('does not guess the repository for a historical commit', async () => {
    execution.githubRepoOwner = null; execution.githubRepoName = null;
    await expect(service.createForExecution(116, 7, { executionId: 155 })).rejects.toThrow(/repository recorded/);
  });
  it('lets a general worker poll all workflow repositories', async () => {
    expect(await service.claim({ workerId: 'general-worker', allowedRepositories: [] })).toBeNull();
    expect(settings.recordWorker).toHaveBeenCalledWith('general-worker', null);
    expect(claimQuery.andWhere).toHaveBeenCalledWith(expect.stringContaining('r."repairAgentEnabled" = true'));
    expect(claimQuery.andWhere).toHaveBeenCalledWith('1=1', { repositories: undefined });
  });
  it('does not let a worker expand the server repository assignment', async () => {
    assignment = { projectIds: [1], repositories: ['qa-team/qa-orders'] };
    await service.claim({ workerId: 'worker', allowedRepositories: [] });
    expect(settings.recordWorker).toHaveBeenCalledWith('worker', ['qa-team/qa-orders']);
    await expect(service.claim({ workerId: 'worker', allowedRepositories: ['other-team/qa-billing'] })).rejects.toThrow(/no overlap/);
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
    expect(updateJob).toHaveBeenCalledWith({ id: 700, status: 'running', leaseToken: 'lease' }, expect.objectContaining({ status: 'cancelled', leaseToken: null }));
  });

  it('rejects a running job with no lease expiry', async () => {
    Object.assign(job, { status: 'running', leaseToken: 'lease', leaseExpiresAt: null });
    await expect(service.heartbeat(700, { leaseToken: 'lease', phase: 'investigating' })).rejects.toThrow(/expired/);
    expect(updateJob).not.toHaveBeenCalled();
  });
  it('persists completion classification and session on the same attempt', async () => {
    Object.assign(job, { status: 'running', projectId: 1, testRunId: 116, attemptCount: 2, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60000) });
    await service.complete(700, { leaseToken: 'lease', status: 'needs_human', diagnosis: 'Application behavior changed', proposedClassification: 'suspected_application_bug', sessionId: 'session-2' });
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 2 }, expect.objectContaining({ status: 'needs_human', sessionId: 'session-2', result: expect.objectContaining({ validation: 'not_run', proposedClassification: 'suspected_application_bug' }) }));
  });
  it('persists triage usage while repair is running and merges it into completion', async () => {
    runningForTriage();
    const triage = { inputTokens: 1000, cachedInputTokens: 800, outputTokens: 100, model: 'gpt-5.5' };
    const repair = { inputTokens: 2000, cachedInputTokens: 1000, outputTokens: 300, model: 'gpt-5.5' };
    await service.submitTriage(700, { leaseToken: 'lease', triage: repairTriage, usage: { triage } });
    expect(updateJob.mock.calls[0][1]).toMatchObject({ result: { usage: { triage } } });
    Object.assign(job, { triage: repairTriage, result: { usage: { triage } } });
    await service.complete(700, { leaseToken: 'lease', status: 'failed', diagnosis: 'Interrupted', usage: { repair } });
    expect(attempts.update).toHaveBeenLastCalledWith({ jobId: 700, attemptNumber: 1 }, expect.objectContaining({ result: expect.objectContaining({ usage: { triage, repair } }) }));
  });
  it('rejects impossible cached token counts before saving usage', async () => {
    runningForTriage();
    await expect(service.submitTriage(700, { leaseToken: 'lease', triage: repairTriage, usage: { triage: { inputTokens: 1, cachedInputTokens: 2, outputTokens: 0 } } })).rejects.toThrow(/Cached tokens/);
    expect(updateJob).not.toHaveBeenCalled();
  });
  it('rejects a late heartbeat instead of writing over a reclaimed lease', async () => {
    Object.assign(job, { status: 'running', testRunId: 116, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60_000) });
    updateJob.mockResolvedValue({ affected: 0 });
    await expect(service.heartbeat(700, { leaseToken: 'lease', phase: 'investigating' })).rejects.toThrow(/lost before the heartbeat/);
    expect(updateJob).toHaveBeenCalledWith(expect.objectContaining({ leaseToken: 'lease', status: 'running', leaseExpiresAt: expect.objectContaining({ _type: 'moreThan' }) }), expect.any(Object));
  });
  it('rejects completion when its lease is lost before persistence', async () => {
    Object.assign(job, { status: 'running', testRunId: 116, projectId: 1, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60_000) });
    updateJob.mockResolvedValue({ affected: 0 });
    await expect(service.complete(700, { leaseToken: 'lease', status: 'failed', diagnosis: 'old worker' })).rejects.toThrow(/lost before completion/);
    expect(updateJob).toHaveBeenCalledWith(expect.objectContaining({ leaseToken: 'lease', status: 'running' }), expect.objectContaining({ status: 'failed' }));
    expect(job.status).toBe('running');
  });

  it('automatically queues every accepted fix for publication even when publishing is unconfigured', async () => {
    runningForTriage();
    job.triage = repairTriage;
    settings.get.mockResolvedValue({ publishingConfigured: false });
    await service.complete(700, { leaseToken: 'lease', status: 'patch_ready', diagnosis: 'Selector fix', patchDiff: 'internal patch', changeSummary: 'Reused heading constant', proposedClassification: 'automation_defect' });
    expect(updateJob).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'patch_ready', publicationStatus: 'off', publicationRequestedAt: null, publicationError: null, patchDiff: 'internal patch' }));
  });
  it.each(['failed', 'needs_human'] as const)('does not publish a %s investigation', async (status) => {
    runningForTriage();
    job.triage = repairTriage;
    await service.complete(700, { leaseToken: 'lease', status, diagnosis: 'No fix' });
    expect(updateJob).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ publicationStatus: 'off' }));
  });
  it('links only saved attachments belonging to the original execution and case', async () => {
    execution.executionIndex = 9;
    Object.assign(job, { projectId: 1, testRunId: 116, executionId: 155, failures: [{ itemId: 901, refId: 'TC-1', title: 'Dashboard', outlineIndex: null, steps: [], background: null, errorLog: 'password=private', attachments: [{ id: 5, name: 'Screenshot', mimeType: 'image/png' }, { id: 7, name: 'Deleted', mimeType: 'text/plain' }] }] });
    items.find.mockResolvedValue([{ id: 901, testCaseId: 44, artifacts: [{ id: 5, storedName: 'shot.png' }, { id: 6, storedName: 'unrelated.txt' }] }]);
    const detail = await service.getForRun(116, 700);
    expect(detail.executionIndex).toBe(9);
    expect(detail.cases[0].resultsPath).toContain('/test-cases/44?build=9&repairJob=700&item=901');
    expect(detail.cases[0].artifacts).toEqual([{ id: 5, name: 'Screenshot', mimeType: 'image/png', path: '/api/artifacts/shot.png' }, { id: 7, name: 'Deleted', mimeType: 'text/plain', path: null }]);
    expect(detail.cases[0].errorLog).not.toContain('private');
    expect(items.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ testRunId: 116, testRunExecutionId: 155 }) }));
  });

  it('keeps job and attempt diffs internal in public detail and list responses', async () => {
    job.patchDiff = 'internal job patch';
    job.leaseToken = 'internal lease';
    job.publicationLeaseToken = 'internal publisher lease';
    attempts.find.mockResolvedValue([{ attemptNumber: 1, diagnosis: 'Fix identified', patchDiff: 'internal attempt patch' }]);
    jobs.find = vi.fn().mockResolvedValue([job]);
    const detail = await service.getForRun(116, 700);
    expect(detail).not.toHaveProperty('patchDiff');
    expect(detail).not.toHaveProperty('leaseToken');
    expect(detail).not.toHaveProperty('publicationLeaseToken');
    expect(detail.attempts[0]).not.toHaveProperty('patchDiff');
    expect(detail.attempts[0].diagnosis).toBe('Fix identified');
    expect((await service.listForRun(116))[0]).not.toHaveProperty('patchDiff');
    expect(job.patchDiff).toBe('internal job patch');
  });

  it('returns the existing build investigation regardless of baseline changes', async () => {
    Object.assign(job, { status: 'patch_ready', testRunId: 116 });
    jobs.findOne.mockResolvedValue(job);
    expect(await service.createForExecution(116,7,{ executionId: 155, baseBranch: 'another-branch' })).toMatchObject({ id: 700 });
    expect(jobs.createQueryBuilder).not.toHaveBeenCalled();
    expect(githubService.getWorkflowRunHeadSha).not.toHaveBeenCalled();
  });
  it.each(['failed', 'needs_human', 'cancelled', 'triaged', 'patch_ready', 'running', 'queued'])('rejects explicit investigation retry for %s without erasing history', async (status) => {
    Object.assign(job, { status, testRunId: 116 });
    (claimQuery as any).getOne.mockResolvedValue(job);
    await expect(service.retryForRun(116, 700)).rejects.toThrow(/once per build/);
    expect(updateJob).not.toHaveBeenCalled();
    expect(attempts.update).not.toHaveBeenCalled();
    expect(events.insert).not.toHaveBeenCalled();
  });
  it('requeues an unaccepted report explicitly while preserving attempt history and selected cases',async()=>{
    const state={...newRepairBuild([901]),startedAt:new Date().toISOString(),providerSelection:{triage:'google' as const}};
    Object.assign(job,{status:'failed',protocolVersion:2,testRunId:116,buildState:state,patchDiff:null,triage:null,
      publicationStatus:'off',publicationRequestedAt:null,errorMessage:'OpenCode returned an invalid structured report; no code change was accepted',attemptCount:1});
    (claimQuery as any).getOne.mockResolvedValue(job);
    expect(await service.retryForRun(116,700)).toEqual({id:700,status:'queued'});
    expect(job).toMatchObject({attemptCount:1,buildState:{caseLimit:20,batches:state.batches},errorMessage:null,publicationRequestedAt:null});
    expect((job.buildState as any).startedAt).toBeUndefined();
    expect((job.buildState as any).providerSelection).toBeUndefined();
    expect(attempts.update).not.toHaveBeenCalled();
    await expect(service.retryForRun(116,700)).rejects.toThrow(/once per build/);
  });
  function failedPreparation() {
    const review=newRepairBuild([901,902]);
    review.batches[0].findings=[{itemId:902,triage:repairTriage},{itemId:901,triage:repairTriage}];
    const state={...newRepairBuild([901,902]),stage:'repair' as const,reviewedBatches:structuredClone(review.batches),
      startedAt:new Date().toISOString(),providerSelection:{triage:'google' as const}};
    Object.assign(job,{status:'failed',protocolVersion:2,testRunId:116,projectId:1,buildState:state,patchDiff:null,triage:null,
      publicationStatus:'off',publicationRequestedAt:null,pullRequestUrl:null,errorMessage:'OpenCode returned an invalid structured report [schema_validation]',attemptCount:2});
    (claimQuery as any).getOne.mockResolvedValue(job);
    settings.get.mockResolvedValue({publishingConfigured:true});
    return state;
  }
  it('requeues failed preparation reassessment with the original review, source and attempt history intact',async()=>{
    const state=failedPreparation();const sourceCommit=job.sourceCommit;
    expect(await service.retryForRun(116,700)).toEqual({id:700,status:'queued'});
    expect(job).toMatchObject({attemptCount:2,sourceCommit,publicationRequestedAt:expect.any(Date),
      buildState:{stage:'repair',reviewedBatches:state.reviewedBatches,batches:state.batches}});
    expect((job.buildState as any).startedAt).toBeUndefined();
    expect((job.buildState as any).providerSelection).toBeUndefined();
    expect(attempts.update).not.toHaveBeenCalled();
    await expect(service.retryForRun(116,700)).rejects.toThrow(/once per build/);
  });
  it.each(['accepted finding','prepared outcome','patch','publication','incomplete review','foreign review case','missing source'])('rejects preparation retry with %s',async reason=>{
    const state=failedPreparation();
    if(reason==='accepted finding')state.batches[0].findings=[{itemId:901,triage:repairTriage}];
    if(reason==='prepared outcome')state.batches[0].outcomes=[{itemId:901,status:'prepared',summary:'A fix'}];
    if(reason==='patch')job.patchDiff='saved patch';
    if(reason==='publication')job.publicationCommit='saved commit';
    if(reason==='incomplete review')state.reviewedBatches[0].findings=[];
    if(reason==='foreign review case')state.reviewedBatches[0].findings[0].itemId=999;
    if(reason==='missing source')job.sourceCommit=null;
    await expect(service.retryForRun(116,700)).rejects.toThrow(/once per build/);
    expect(claimJobs.save).not.toHaveBeenCalled();expect(attempts.update).not.toHaveBeenCalled();
  });
  it('refuses preparation retry when publishing or the run is disabled',async()=>{
    failedPreparation();settings.get.mockResolvedValue({publishingConfigured:false});
    await expect(service.retryForRun(116,700)).rejects.toThrow(/not configured/);
    settings.get.mockResolvedValue({publishingConfigured:true});run.repairAgentEnabled=false;
    await expect(service.retryForRun(116,700)).rejects.toThrow(/off for this test run/);
    expect(claimJobs.save).not.toHaveBeenCalled();
  });
  it('records a new attempt with runtime metadata and workflow context on claim', async () => {
    Object.assign(job, { status: 'queued', attemptCount: 0, repositoryOwner: 'ninja-van', repositoryName: 'qa-cs---py', workflowFile: 'tests.yml', jobPlanYaml: 'plan: test' });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    const result = await service.claim({ workerId: 'worker', runtimeMetadata: { codexVersion: 'codex-cli 0.130.0', nodeVersion: 'v24' } });
    expect(result).toMatchObject({ attemptCount: 1, workflowFile: 'tests.yml', jobPlanYaml: 'plan: test' });
    expect(attempts.insert).toHaveBeenCalledWith(expect.objectContaining({ jobId: 700, attemptNumber: 1, runtimeMetadata: { codexVersion: 'codex-cli 0.130.0', nodeVersion: 'v24' } }));
    expect(claimQuery.andWhere).toHaveBeenCalledWith('job.projectId IN (:...projectIds)', { projectIds: [1] });
  });
  it('closes an expired attempt before recording its replacement', async () => {
    Object.assign(job, { status: 'running', attemptCount: 2 });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    await service.claim({ workerId: 'new-worker' });
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 2 }, expect.objectContaining({ status: 'failed' }));
    expect(attempts.insert).toHaveBeenCalledWith(expect.objectContaining({ attemptNumber: 3 }));
  });
  it('marks unfinished provider calls interrupted with unknown usage during lease recovery', async () => {
    Object.assign(job, { status: 'running', attemptCount: 2 });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    attempts.findOne.mockResolvedValue({ runtimeMetadata: {
      harness: 'opencode',
      executions: [
        { id: 'started', phase: 'triage', batch: 0, sequence: 1, provider: 'cursor', requestedModel: 'composer-2.5', status: 'started', startedAt: '2026-10-20T00:00:00.000Z', usage: null },
        { id: 'completed', phase: 'triage', batch: 0, sequence: 2, provider: 'google', requestedModel: 'gemini-2.5-flash-lite', status: 'completed', startedAt: '2026-10-20T00:00:01.000Z', finishedAt: '2026-10-20T00:00:02.000Z', usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 } },
      ],
    } });
    await service.claim({ workerId: 'new-worker' });
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 2 }, expect.objectContaining({
      runtimeMetadata: expect.objectContaining({ executions: [
        expect.objectContaining({ id: 'started', status: 'interrupted', usage: null, finishedAt: expect.any(String) }),
        expect.objectContaining({ id: 'completed', status: 'completed' }),
      ] }),
    }));
  });

  it('rejects repairs until the run explicitly opts in', async () => {
    run.repairAgentEnabled = false;
    await expect(service.createForExecution(116, 7, { executionId: 155 })).rejects.toThrow(/off for this test run/);
    expect(capturedValues).toBeNull();
  });

});
