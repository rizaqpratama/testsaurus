import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationRepairJob } from './automation-repair-job.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import type { AutomationRepairTriage } from '@testsaurus/shared';
import { AutomationRepairsService } from './automation-repairs.service';

const caseAssessment = { itemId: 901, expectedBehavior: 'Dashboard loads', observedBehavior: 'Locator not found', expectationCitations: [{ sourceId: 'case:901', quote: 'Dashboard loads' }], whyAutomationIsWrong: 'The assertion remains intact; the navigation locator uses the wrong anchor', intentImpact: 'preserves' as const, baselineState: 'defect_present' as const, cause: 'automation_defect' as const, action: 'repair' as const, confidence: 'high' as const, repeatability: 'unknown' as const, evidence: ['Recorded DOM shows the expected dashboard'], limitations: [] };
const decisionContext = { protocolVersion: 2 as const, context: null, sources: [{ id: 'case:901', kind: 'case' as const, itemIds: [901], title: 'TC-1', content: 'Dashboard loads', contentHash: 'test', recordedAt: '2026-10-14' }], comparisons: [], limitations: [] };
const repairTriage: AutomationRepairTriage = { protocolVersion: 2, evidenceValidated: true, cases: [caseAssessment], baselineState: 'defect_present', cause: 'automation_defect', repeatability: 'unknown', action: 'repair', confidence: 'high', reasoning: 'The selector does not match the recorded DOM', evidence: ['TC-1: selector mismatch'], limitations: [] };

describe('AutomationRepairsService', () => {
  let service: AutomationRepairsService;
  let githubService: { getWorkflowRunHeadSha: ReturnType<typeof vi.fn> };
  let settings: { get: ReturnType<typeof vi.fn>; recordWorker: ReturnType<typeof vi.fn> };
  let claimQuery: { andWhere: ReturnType<typeof vi.fn> };
  let job: Record<string, unknown>;
  let updateJob: Mock;
  let run: Record<string, unknown>;
  let execution: Record<string, unknown>;
  let jobs: Record<string, Mock>;
  let events: Record<string, Mock>;
  let attempts: Record<string, Mock>;
  let assignment: { projectIds: number[]; repositories: string[] | null };
  let claimJobs: Record<string, Mock>;
  let capturedValues: Record<string, unknown> | null;

  beforeEach(() => {
    const headSha = 'b'.repeat(40);
    githubService = { getWorkflowRunHeadSha: vi.fn().mockResolvedValue(headSha) };
    capturedValues = null;
    assignment = { projectIds: [1], repositories: null };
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
    job = { failures: [{ itemId: 901 }], decisionContext, id: 700, leaseToken: null, status: 'queued', sourceCommit: headSha, triage: repairTriage };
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
    jobs = {
      findOneBy: vi.fn(async () => ({ ...job })),
      update: updateJob,
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      findOneByOrFail: vi.fn().mockResolvedValue(job),
      findOne: vi.fn().mockResolvedValue(job),
    };
    events = {
      insert: vi.fn().mockResolvedValue(undefined),
      find: vi.fn().mockResolvedValue([]),
    };

    claimQuery = { setLock: vi.fn().mockReturnThis(), setOnLocked: vi.fn().mockReturnThis(), where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), getOne: vi.fn().mockResolvedValue(null) } as typeof claimQuery;
    attempts = { find: vi.fn().mockResolvedValue([]), update: vi.fn(), insert: vi.fn() };
    claimJobs = { createQueryBuilder: vi.fn(() => claimQuery), save: vi.fn(async (value) => value) };
    service = new AutomationRepairsService(
      { getRepository: () => ({ find: vi.fn().mockResolvedValue([]) }), transaction: vi.fn(async (callback) => callback({ getRepository: (entity: unknown) => entity === AutomationRepairJob ? { ...claimJobs, ...jobs, createQueryBuilder: (...args: unknown[]) => args[0] === 'job' ? claimQuery : jobs.createQueryBuilder() } : entity === AutomationRepairAttempt ? attempts : events })) } as never,
      githubService as never,
      runs as never,
      executions as never,
      items as never,
      jobs as never,
      events as never,
      settings as never,
      { assignment: vi.fn(() => assignment), assertJob: vi.fn() } as never,
      attempts as never,
      { build: vi.fn().mockResolvedValue(decisionContext), check: vi.fn().mockResolvedValue([]) } as never,
    );
  });


  function runningForTriage() {
    Object.assign(job, { status: 'running', projectId: 1, testRunId: 116, attemptCount: 1, triage: null, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60000) });
  }
  it('stops an already-fixed baseline when every case supports the conclusion', async () => {
    runningForTriage();
    const decision = await service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, baselineState: 'already_fixed', action: 'already_fixed', cases: [{ ...caseAssessment, baselineState: 'already_fixed', action: 'already_fixed' }] } });
    expect(decision).toMatchObject({ decision: 'stop', triage: { action: 'already_fixed' } });
    expect(updateJob.mock.calls[0][1]).toMatchObject({ status: 'triaged', publicationStatus: 'off', leaseToken: null });
  });
  it('requires confirmation that the defect remains in the selected baseline', async () => {
    runningForTriage();
    expect(await service.submitTriage(700, { leaseToken: 'lease', triage: { ...repairTriage, baselineState: 'unknown' } })).toMatchObject({ decision: 'stop', triage: { action: 'investigate' } });
  });
  it('limits automatic expired-lease recoveries and preserves explicit retry', async () => {
    Object.assign(job, { status: 'running', attemptCount: 3, recoveryCount: 2 });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    expect(await service.claim({ protocolVersion: 2, workerId: 'worker' })).toBeNull();
    expect(claimJobs.save).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed', publicationStatus: 'off', leaseToken: null }));
    expect(attempts.insert).not.toHaveBeenCalled();
  });
  it('supports a job-specific failing commit and separate PR base without changing project defaults', async () => {
    settings.get.mockResolvedValue({ baseBranch: 'master', sourceMode: 'latest_branch' });
    execution.commit = 'd'.repeat(40);
    await service.createForExecution(116, 5, { executionId: 155, itemIds: [901], sourceMode: 'execution_commit', baseBranch: 'codex/repair-check' });
    expect(capturedValues).toMatchObject({ sourceMode: 'execution_commit', sourceCommit: 'd'.repeat(40), sourceBranch: 'codex/repair-check' });
  });
  it('records retry reasoning and finishes without a patch or publication', async () => {
    runningForTriage();
    const triage = { ...repairTriage, cause: 'environment' as const, repeatability: 'suspected_intermittent' as const, action: 'retry' as const, cases: [{ ...caseAssessment, cause: 'environment' as const, repeatability: 'suspected_intermittent' as const, action: 'retry' as const }] };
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
    expect(await service.claim({ protocolVersion: 2, workerId: 'general-worker', allowedRepositories: [] })).toBeNull();
    expect(settings.recordWorker).toHaveBeenCalledWith('general-worker', null);
    expect(claimQuery.andWhere).toHaveBeenCalledWith(expect.stringContaining('r."repairAgentEnabled" = true'));
    expect(claimQuery.andWhere).toHaveBeenCalledWith('1=1', { repositories: undefined });
  });
  it('does not let a worker expand the server repository assignment', async () => {
    assignment = { projectIds: [1], repositories: ['qa-team/qa-orders'] };
    await service.claim({ protocolVersion: 2, workerId: 'worker', allowedRepositories: [] });
    expect(settings.recordWorker).toHaveBeenCalledWith('worker', ['qa-team/qa-orders']);
    await expect(service.claim({ protocolVersion: 2, workerId: 'worker', allowedRepositories: ['other-team/qa-billing'] })).rejects.toThrow(/no overlap/);
  });
  it('filters claims to an explicitly advertised repository list', async () => {
    await service.claim({ protocolVersion: 2, workerId: 'restricted-worker', allowedRepositories: ['QA-Team/qa-orders', 'other-team/qa-billing'] });
    expect(claimQuery.andWhere).toHaveBeenCalledWith(expect.stringContaining('IN (:...repositories)'), { repositories: ['qa-team/qa-orders', 'other-team/qa-billing'] });
  });
  it('preserves the capability of a legacy single-repository worker', async () => {
    await service.claim({ protocolVersion: 2, workerId: 'legacy-worker', allowedRepository: 'ninja-van/qa-cs---py' });
    expect(settings.recordWorker).toHaveBeenCalledWith('legacy-worker', ['ninja-van/qa-cs---py']);
  });
  it('rejects malformed worker repository capabilities before querying jobs', async () => {
    await expect(service.claim({ protocolVersion: 2, workerId: 'worker', allowedRepositories: ['https://example.com/repo'] })).rejects.toThrow(/Invalid worker/);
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
  it('rejects completion when its lease is lost during configuration lookup', async () => {
    Object.assign(job, { status: 'running', testRunId: 116, projectId: 1, leaseToken: 'lease', leaseExpiresAt: new Date(Date.now() + 60_000) });
    settings.get.mockResolvedValue({ autoPublishDraft: false });
    updateJob.mockResolvedValue({ affected: 0 });
    await expect(service.complete(700, { leaseToken: 'lease', status: 'failed', diagnosis: 'old worker' })).rejects.toThrow(/lost before completion/);
    expect(updateJob).toHaveBeenCalledWith(expect.objectContaining({ leaseToken: 'lease', status: 'running' }), expect.objectContaining({ status: 'failed' }));
    expect(job.status).toBe('running');
  });

  it('retains the terminal job instead of queueing duplicate work', async () => {
    Object.assign(job, { status: 'patch_ready', testRunId: 116, dedupeKey: 'same-key' });
    jobs.createQueryBuilder().execute.mockResolvedValue({ identifiers: [] });
    const result = await service.createForExecution(116, 7, { executionId: 155, itemIds: [901] });
    expect(result.id).toBe(700);
    expect(result.status).toBe('patch_ready');
    expect(jobs.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { dedupeKey: expect.any(String) } }));
    expect(events.insert).not.toHaveBeenCalled();
  });
  it('explicitly retries the same failed job without erasing its attempts', async () => {
    Object.assign(job, { status: 'failed', testRunId: 116, attemptCount: 2 });
    attempts.find.mockResolvedValue([{ attemptNumber: 1 }, { attemptNumber: 2 }]);
    const result = await service.retryForRun(116, 700);
    expect(result.attempts).toHaveLength(2);
    expect(updateJob.mock.calls[0][1]).not.toHaveProperty('attemptCount');
    expect(attempts.update).not.toHaveBeenCalled();
  });
  it('cannot retry a patch-ready job and create a second investigation', async () => {
    updateJob.mockResolvedValue({ affected: 0 });
    await expect(service.retryForRun(116, 700)).rejects.toThrow(/Only unsuccessful/);
    expect(events.insert).not.toHaveBeenCalled();
  });
  it('records a new attempt with runtime metadata and workflow context on claim', async () => {
    Object.assign(job, { status: 'queued', attemptCount: 0, repositoryOwner: 'ninja-van', repositoryName: 'qa-cs---py', workflowFile: 'tests.yml', jobPlanYaml: 'plan: test' });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    const result = await service.claim({ protocolVersion: 2, workerId: 'worker', runtimeMetadata: { codexVersion: 'codex-cli 0.130.0', nodeVersion: 'v24' } });
    expect(result).toMatchObject({ attemptCount: 1, workflowFile: 'tests.yml', jobPlanYaml: 'plan: test' });
    expect(attempts.insert).toHaveBeenCalledWith(expect.objectContaining({ jobId: 700, attemptNumber: 1, runtimeMetadata: { codexVersion: 'codex-cli 0.130.0', nodeVersion: 'v24' } }));
    expect(claimQuery.andWhere).toHaveBeenCalledWith('job.projectId IN (:...projectIds)', { projectIds: [1] });
  });
  it('closes an expired attempt before recording its replacement', async () => {
    Object.assign(job, { status: 'running', attemptCount: 2 });
    (claimQuery as unknown as { getOne: ReturnType<typeof vi.fn> }).getOne.mockResolvedValue(job);
    await service.claim({ protocolVersion: 2, workerId: 'new-worker' });
    expect(attempts.update).toHaveBeenCalledWith({ jobId: 700, attemptNumber: 2 }, expect.objectContaining({ status: 'failed' }));
    expect(attempts.insert).toHaveBeenCalledWith(expect.objectContaining({ attemptNumber: 3 }));
  });

  it('rejects repairs until the run explicitly opts in', async () => {
    run.repairAgentEnabled = false;
    await expect(service.createForExecution(116, 7, { executionId: 155, itemIds: [901] })).rejects.toThrow(/off for this test run/);
    expect(capturedValues).toBeNull();
  });

});
