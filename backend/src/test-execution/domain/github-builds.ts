import {
  ConflictException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  decideGithubCompletionStatus,
  executionOccupiesGithubBuildSlot,
  isActiveGithubBuildStatus,
  type GithubReconcileStatus,
} from '@testsaurus/shared';
import {
  EntityManager,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { IdentityAuditFacade } from '../../identity/public/identity-audit.facade';
import { AuditActor } from '../../identity/public/audit-record';
import { GithubWorkflowClient } from './github-workflow.client';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRun } from './test-run.entity';
import {
  GITHUB_CORRELATION_ATTEMPTS,
  GITHUB_RUN_LIST_PAGE_SIZE,
  GITHUB_RUN_LIST_MAX_PAGES,
  GITHUB_CORRELATION_DELAY_MS,
  GithubDispatchContext,
} from './test-run-support';
import { TestRunReader } from './test-run-reader';
import { ManualExecutionState } from './manual-execution-state';

@Injectable()
export class GithubBuilds {
  private readonly logger = new Logger(GithubBuilds.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    private readonly githubService: GithubWorkflowClient,
    private readonly reader: TestRunReader,
    private readonly manualState: ManualExecutionState,
    @Optional() private readonly auditLog?: IdentityAuditFacade,
    @Optional() private readonly usersService?: IdentityFacade,
  ) {}

  /** Label shown as the GitHub Actions run name, e.g. `Lan — Execution #2 (Run #56)`. */
  buildGithubRunName(run: TestRun, executionIndex: number): string {
    const name = (run.name ?? '').trim().slice(0, 80) || `Test run #${run.id}`;
    return `${name} — Execution #${executionIndex} (Run #${run.id})`;
  }

  buildGithubWorkflowUrl(
    owner: string | null | undefined,
    repo: string | null | undefined,
    runId: string,
  ): string | null {
    const normalizedOwner = owner?.trim();
    const normalizedRepo = repo?.trim();
    const normalizedRunId = runId.trim();
    if (!normalizedOwner || !normalizedRepo || !normalizedRunId) return null;
    return `https://github.com/${normalizedOwner}/${normalizedRepo}/actions/runs/${normalizedRunId}`;
  }

  async correlateGithubRun(
    runId: number,
    executionId: number,
    ctx: Pick<GithubDispatchContext, 'repoOwner' | 'repoName' | 'workflowPath' | 'branch' | 'githubToken'>,
    attemptsOverride?: number,
  ): Promise<void> {
    try {
      const run = await this.runRepo.findOne({ where: { id: runId } });
      const execution = await this.executionRepo.findOne({ where: { id: executionId, testRunId: runId } });
      if (!run || !execution?.startedAt) return;
      const captured = {
        startedAtMs: execution.startedAt.getTime(),
        dispatchAttempt: execution.githubDispatchAttempt,
      };
      if (!this.correlationStillOwnsExecution(execution, captured)) return;

      const linkedExecutions = await this.executionRepo.find({
        where: { testRunId: runId, githubRunId: Not(IsNull()) },
        select: ['id', 'githubRunId'],
      });
      const excludeRunIds = new Set(
        linkedExecutions
          .filter((linked) => linked.id !== executionId && linked.githubRunId)
          .map((linked) => linked.githubRunId!),
      );
      const matchCriteria = {
        expectedDisplayTitle: this.buildGithubRunName(run, execution.executionIndex),
        notBefore: execution.startedAt,
        excludeRunIds,
      };
      const attempts = attemptsOverride ?? (execution.status === 'pending' ? GITHUB_CORRELATION_ATTEMPTS : 1);

      let correlated: { id: number; html_url?: string } | null = null;
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (attempt > 0) await this.wait(GITHUB_CORRELATION_DELAY_MS);
        correlated = await this.findMatchingGithubRun(
          ctx.repoOwner,
          ctx.repoName,
          ctx.workflowPath,
          ctx.branch,
          ctx.githubToken,
          matchCriteria,
        );
        if (correlated) break;
      }

      const freshExecution = await this.executionRepo.findOne({ where: { id: executionId, testRunId: runId } });
      if (!freshExecution || !this.correlationStillOwnsExecution(freshExecution, captured)) return;

      if (correlated) {
        freshExecution.githubRunId = String(correlated.id);
        freshExecution.githubWorkflowUrl = correlated.html_url
          ?? this.buildGithubWorkflowUrl(ctx.repoOwner, ctx.repoName, String(correlated.id));
      }

      if (freshExecution.status === 'pending' && freshExecution.commit) {
        const check = await this.createOrUpdateGithubCheck(
          {
            owner: ctx.repoOwner,
            repo: ctx.repoName,
            token: ctx.githubToken,
            headSha: freshExecution.commit,
          },
          {
            status: 'in_progress',
            detailsUrl: freshExecution.githubWorkflowUrl ?? undefined,
            outputTitle: `Testsaurus Run #${runId}`,
            outputSummary: 'Run dispatched from Testsaurus. Waiting for ingest results.',
          },
          freshExecution.githubCheckRunId ?? undefined,
        );
        if (check?.id) {
          freshExecution.githubCheckRunId = String(check.id);
        }
      }

      if (!correlated && freshExecution.status !== 'pending') return;

      await this.executionRepo.save(freshExecution);
      const freshRun = await this.runRepo.findOne({ where: { id: runId } });
      if (freshRun) await this.manualState.persistCurrentExecutionMirror(freshRun, freshExecution);
    } catch (err) {
      // Best-effort: a later sync can look again. Ingest still requires a GitHub run id or execution id.
      this.logger.warn(
        `correlateGithubRun run#${runId} execution#${executionId} failed — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private correlationStillOwnsExecution(
    execution: TestRunExecution,
    captured: { startedAtMs: number; dispatchAttempt: string | null },
  ): boolean {
    if (execution.githubRunId) return false;
    if (!execution.startedAt || execution.startedAt.getTime() !== captured.startedAtMs) return false;
    if (captured.dispatchAttempt && execution.githubDispatchAttempt !== captured.dispatchAttempt) return false;
    return execution.status !== 'created' && execution.status !== 'not_started';
  }

  async createOrUpdateGithubCheck(
    target: { owner: string; repo: string; token: string; headSha: string },
    state: {
      status: 'in_progress' | 'completed';
      conclusion?: 'success' | 'failure' | 'cancelled';
      completedAt?: string;
      detailsUrl?: string;
      outputTitle: string;
      outputSummary: string;
    },
    existingCheckRunId?: string,
  ): Promise<{ id?: number } | null> {
    const method = existingCheckRunId ? 'PATCH' : 'POST';
    const url = existingCheckRunId
      ? `${this.githubService.apiBase(target.token)}/repos/${target.owner}/${target.repo}/check-runs/${existingCheckRunId}`
      : `${this.githubService.apiBase(target.token)}/repos/${target.owner}/${target.repo}/check-runs`;
    const payload = {
      name: 'Testsaurus',
      ...(!existingCheckRunId ? { head_sha: target.headSha } : {}),
      status: state.status,
      conclusion: state.conclusion,
      completed_at: state.completedAt,
      details_url: state.detailsUrl,
      output: {
        title: state.outputTitle,
        summary: state.outputSummary,
      },
    };
    const res = await fetch(url, {
      method,
      headers: this.githubService.headers(target.token),
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: number };
    return data;
  }

  private async findMatchingGithubRun(
    owner: string,
    repo: string,
    workflowPath: string,
    branch: string,
    token: string,
    criteria: {
      expectedDisplayTitle: string;
      notBefore: Date;
      excludeRunIds: ReadonlySet<string>;
    },
  ): Promise<{ id: number; html_url?: string } | null> {
    const notBeforeMs = Math.floor(criteria.notBefore.getTime() / 1000) * 1000;
    for (let page = 1; page <= GITHUB_RUN_LIST_MAX_PAGES; page++) {
      const res = await fetch(
        `${this.githubService.apiBase(token)}/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowPath)}/runs?event=workflow_dispatch&branch=${encodeURIComponent(branch)}&per_page=${GITHUB_RUN_LIST_PAGE_SIZE}&page=${page}`,
        { headers: this.githubService.headers(token) },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        workflow_runs?: Array<{
          id: number;
          html_url?: string;
          display_title?: string;
          name?: string;
          created_at?: string;
        }>;
      };
      const workflowRuns = data.workflow_runs ?? [];
      for (const workflowRun of workflowRuns) {
        const displayTitle = workflowRun.display_title ?? workflowRun.name ?? '';
        if (displayTitle !== criteria.expectedDisplayTitle) continue;
        if (criteria.excludeRunIds.has(String(workflowRun.id))) continue;
        const createdAtMs = workflowRun.created_at ? new Date(workflowRun.created_at).getTime() : Number.NaN;
        if (!Number.isFinite(createdAtMs) || createdAtMs < notBeforeMs) continue;
        return {
          id: workflowRun.id,
          html_url: workflowRun.html_url
            ?? this.buildGithubWorkflowUrl(owner, repo, String(workflowRun.id))
            ?? undefined,
        };
      }
      if (workflowRuns.length < GITHUB_RUN_LIST_PAGE_SIZE) break;
    }
    return null;
  }

  private async publishCancellationCheck(
    run: TestRun,
    execution: TestRunExecution,
    token: string,
  ): Promise<void> {
    if (!execution.commit || !execution.githubRepoOwner || !execution.githubRepoName) return;
    try {
      const check = await this.createOrUpdateGithubCheck(
        {
          owner: execution.githubRepoOwner,
          repo: execution.githubRepoName,
          token,
          headSha: execution.commit,
        },
        {
          status: 'completed',
          conclusion: 'cancelled',
          completedAt: new Date().toISOString(),
          detailsUrl: execution.githubWorkflowUrl ?? undefined,
          outputTitle: `Testsaurus Run #${run.id}`,
          outputSummary: 'Workflow was cancelled. Testsaurus did not invent scenario results.',
        },
        execution.githubCheckRunId ?? undefined,
      );
      if (check?.id) {
        execution.githubCheckRunId = String(check.id);
        await this.executionRepo.save(execution);
      }
    } catch {
      // The build status is already cancelled. A missed check can be retried later.
    }
  }

  /**
   * Resolves the GitHub run this dispatch created and stores it on the execution.
   * `githubRunId` is what routes the eventual ingest back to THIS execution, so a
   * re-run of an older build does not land on the current one.
   */
  /** Seam so tests can run the correlation retries without real sleeps. */
  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async recoverMissingGithubWorkflowLink(
    runId: number,
    execution: TestRunExecution,
    actor: AuditActor,
  ): Promise<void> {
    if (execution.githubRunId || !execution.startedAt) return;
    const repoOwner = execution.githubRepoOwner?.trim();
    const repoName = execution.githubRepoName?.trim();
    const workflowPath = execution.githubWorkflowFile?.trim();
    const branch = execution.branch?.trim();
    if (!repoOwner || !repoName || !workflowPath || !branch) return;
    const tokenOwnerId = actor.id ?? execution.githubActorUserId;
    if (!tokenOwnerId) return;
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(tokenOwnerId);
    } catch {
      return;
    }
    if (!githubToken) return;
    await this.correlateGithubRun(runId, execution.id, {
      repoOwner,
      repoName,
      workflowPath,
      branch,
      githubToken,
    }, 1);
  }

  private githubWorkflowTerminalStatus(
    current: string,
    githubStatus: string,
    conclusion: string | null,
  ): 'cancelled' | 'failed' | 'timed_out' | null {
    if (conclusion === 'cancelled') return 'cancelled';
    if (current !== 'stopping') return null;
    if (githubStatus !== 'completed') return null;
    // Success is not a result set. Ingest is what may mark the build completed.
    if (conclusion === 'timed_out') return 'timed_out';
    if (conclusion === 'failure') return 'failed';
    return null;
  }

  /**
   * Closes an active execution whose GitHub run already finished but never
   * ingested. Returns the applied status, or null when it left the build alone.
   * Writes only while the execution is still in flight, so an ingest that
   * finished (or finishes) first always wins.
   */
  async reconcileFinishedGithubRun(
    executionId: number,
    graceMinutes: number,
    now = new Date(),
  ): Promise<GithubReconcileStatus | null> {
    const active = ['pending', 'running', 'stopping'] as const;
    const execution = await this.executionRepo.findOne({ where: { id: executionId } });
    if (
      !execution?.githubRunId || !execution.githubRepoOwner || !execution.githubRepoName
      || !execution.githubActorUserId || !(active as readonly string[]).includes(execution.status)
    ) return null;

    let githubToken: string | null = null;
    try {
      githubToken = (await this.usersService?.resolveGithubToken(execution.githubActorUserId)) ?? null;
    } catch {
      githubToken = null;
    }
    if (!githubToken) {
      this.logger.warn(`Cannot reconcile run ${execution.testRunId} execution ${execution.id}: no usable GitHub token`);
      return null;
    }

    let workflow: { status: string; conclusion: string | null; updatedAt?: Date | null };
    try {
      workflow = await this.githubService.getWorkflowRun(
        execution.githubRepoOwner,
        execution.githubRepoName,
        githubToken,
        execution.githubRunId,
      );
    } catch {
      return null;
    }

    const previousStatus = execution.status;
    const next = decideGithubCompletionStatus({
      executionStatus: previousStatus,
      githubStatus: workflow.status,
      conclusion: workflow.conclusion,
      githubUpdatedAt: workflow.updatedAt ?? null,
      now,
      graceMinutes,
    });
    if (!next) return null;

    // One conditional write, so an ingest that landed since the read is not clobbered.
    const result = await this.executionRepo.update(
      { id: execution.id, status: In([...active]), finishedAt: IsNull() },
      { status: next, finishedAt: now },
    );
    if (!result?.affected) return null;

    const run = await this.runRepo.findOne({ where: { id: execution.testRunId } });
    const fresh = await this.executionRepo.findOne({ where: { id: execution.id } });
    if (!run || !fresh) return next;
    await this.manualState.persistCurrentExecutionMirror(run, fresh);
    this.auditLog?.log('TestRun', run.id, run.projectId, 'updated', { id: null, sub: 'github build reconcile' }, {
      action: 'github_completion_reconciled',
      executionId: execution.id,
      executionIndex: execution.executionIndex,
      githubRunId: execution.githubRunId,
      githubConclusion: workflow.conclusion,
      reason: 'GitHub workflow completed without ingesting results',
      graceMinutes,
      changes: { status: { old: previousStatus, new: next } },
    });
    if (next === 'cancelled') {
      await this.publishCancellationCheck(run, fresh, githubToken);
    } else if (execution.commit && execution.githubCheckRunId) {
      try {
        await this.createOrUpdateGithubCheck(
          { owner: execution.githubRepoOwner, repo: execution.githubRepoName, token: githubToken, headSha: execution.commit },
          {
            status: 'completed',
            conclusion: 'failure',
            completedAt: now.toISOString(),
            detailsUrl: execution.githubWorkflowUrl ?? undefined,
            outputTitle: `Testsaurus Run #${run.id}`,
            outputSummary: 'Workflow finished without ingesting results.',
          },
          execution.githubCheckRunId,
        );
      } catch {
        // Best effort: the execution is already closed.
      }
    }
    return next;
  }

  async findActiveGithubExecution(runId: number): Promise<TestRunExecution | null> {
    const executions = await this.executionRepo.find({ where: { testRunId: runId } });
    return executions.find((execution) => isActiveGithubBuildStatus(execution.status)) ?? null;
  }

  async restoreExecutionAfterGithubRejection(
    run: TestRun,
    execution: TestRunExecution,
    previousStatus: TestRunExecution['status'],
    previousFinishedAt: Date | null,
  ): Promise<void> {
    execution.status = previousStatus;
    execution.finishedAt = previousFinishedAt;
    await this.executionRepo.save(execution);
    await this.manualState.persistCurrentExecutionMirror(run, execution);
  }

  activeGithubBuildMessage(execution: Pick<TestRunExecution, 'executionIndex' | 'status'>): string {
    return `A GitHub build is already active for this test run (Build #${execution.executionIndex}, ${execution.status}). Wait for it to finish before starting another.`;
  }

  async assertGithubBuildSlotAvailable(
    em: EntityManager,
    runId: number,
    ignoreExecutionId?: number,
  ): Promise<void> {
    const executions = await em.find(TestRunExecution, { where: { testRunId: runId } });
    const blocking = executions.find((execution) => executionOccupiesGithubBuildSlot(execution, ignoreExecutionId));
    if (blocking) throw new ConflictException(this.activeGithubBuildMessage(blocking));
  }

  normalizeWorkflowPath(path: string): string {
    const value = path.trim().replace(/^\/+/, '');
    if (!value) return '';
    if (value.startsWith('.github/workflows/')) return value;
    return `.github/workflows/${value}`;
  }

  /**
   * Reads the linked workflow run and records a terminal cancellation without inventing case results.
   * A stop that loses the race to a finished workflow keeps that finished status instead.
   */
  async syncGithubBuild(
    id: number,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRun> {
    const active = await this.findActiveGithubExecution(id);
    if (active && !active.githubRunId) {
      await this.recoverMissingGithubWorkflowLink(id, active, actor);
      return this.reader.findOne(id);
    }
    if (!active?.githubRunId || !active.githubRepoOwner || !active.githubRepoName) {
      const run = await this.reader.findOne(id);
      const current = run.currentExecution;
      if (current && !current.githubRunId && current.startedAt) {
        await this.recoverMissingGithubWorkflowLink(id, current, actor);
        return this.reader.findOne(id);
      }
      return run;
    }
    const tokenOwnerId = actor.id ?? active.githubActorUserId;
    if (!tokenOwnerId) return this.reader.findOne(id);
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(tokenOwnerId);
    } catch {
      return this.reader.findOne(id);
    }
    if (!githubToken) return this.reader.findOne(id);

    let workflow: { status: string; conclusion: string | null };
    try {
      workflow = await this.githubService.getWorkflowRun(
        active.githubRepoOwner,
        active.githubRepoName,
        githubToken,
        active.githubRunId,
      );
    } catch {
      return this.reader.findOne(id);
    }

    const previousStatus = active.status;
    const nextStatus = this.githubWorkflowTerminalStatus(previousStatus, workflow.status, workflow.conclusion);
    if (!nextStatus) return this.reader.findOne(id);

    active.status = nextStatus;
    active.finishedAt = new Date();
    await this.executionRepo.save(active);
    const run = await this.runRepo.findOne({ where: { id } });
    if (run) await this.manualState.persistCurrentExecutionMirror(run, active);
    if (nextStatus === 'cancelled' && previousStatus !== 'stopping' && run) {
      this.auditLog?.log('TestRun', id, run.projectId, 'updated', { id: null, sub: null }, {
        action: 'github_cancel_observed',
        observedByUserId: actor.id,
        executionIndex: active.executionIndex,
        githubRunId: active.githubRunId,
      });
    }
    if (nextStatus === 'cancelled' && run) {
      await this.publishCancellationCheck(run, active, githubToken);
    }
    return this.reader.findOne(id);
  }
}
