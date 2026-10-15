import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, MoreThan, Raw, Repository } from 'typeorm';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
import { TestRunItem } from '../test-runs/test-run-item.entity';
import {
  AutomationRepairFailureSnapshot,
  AutomationRepairJob,
  AutomationRepairJobStatus,
  AutomationRepairPhase,
} from './automation-repair-job.entity';
import { AutomationRepairJobEvent } from './automation-repair-job-event.entity';
import { CreateAutomationRepairJobDto } from './dto/create-automation-repair-job.dto';
import { ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, HeartbeatAutomationRepairJobDto, SubmitAutomationRepairTriageDto } from './dto/automation-repair-worker.dto';
import { parseRepairTriage, validateRepairAssessments, repairPatchIntentConcerns, permitsAutomationRepair, redactRepairText, type AutomationRepairTriage } from '@testsaurus/shared';
import { GithubService } from '../github/github.service';
import { AutomationRepairContextService, boundRepairSources, repairHash } from './automation-repair-context.service';
import { AutomationRepairReview } from './automation-repair-review.entity';
import { AutomationRepairAttempt } from './automation-repair-attempt.entity';
import { AutomationRepairWorkerPolicy } from './automation-repair-worker-policy';
import { validRepairRepository } from './automation-repair-repository';
import { validRepairBranch, AutomationRepairSettingsService } from './automation-repair-settings.service';

const LEASE_MS = 300_000;
const MAX_AUTOMATIC_RECOVERIES = 2;
const MAX_FAILURE_TEXT = 12_000;

@Injectable()
export class AutomationRepairsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly githubService: GithubService,
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    @InjectRepository(TestRunExecution) private readonly executions: Repository<TestRunExecution>,
    @InjectRepository(TestRunItem) private readonly items: Repository<TestRunItem>,
    @InjectRepository(AutomationRepairJob) private readonly jobs: Repository<AutomationRepairJob>,
    @InjectRepository(AutomationRepairJobEvent) private readonly events: Repository<AutomationRepairJobEvent>,
    private readonly settings: AutomationRepairSettingsService,
    private readonly workerPolicy: AutomationRepairWorkerPolicy,
    @InjectRepository(AutomationRepairAttempt) private readonly attempts: Repository<AutomationRepairAttempt>,
    private readonly contexts: AutomationRepairContextService,
  ) {}

  async listForRun(runId: number, executionId?: number) {
    const jobs = await this.jobs.find({
      where: { testRunId: runId, ...(executionId ? { executionId } : {}) },
      order: { createdAt: 'DESC' },
      take: 50,
    });
    return jobs.map((job) => this.toPublicJob(job, false));
  }

  async createForExecution(
    runId: number,
    userId: number,
    dto: CreateAutomationRepairJobDto,
    parentJobId?: number,
  ) {
    const run = await this.runs.findOne({ where: { id: runId }, relations: ['project', 'automationConfig', 'automationConfig.workflow', 'testSuiteWorkflow'] });
    if (!run) throw new NotFoundException('Test run not found');
    if (run.executionMode !== 'automated') throw new BadRequestException('Repair jobs require an automated test run');
    if (!run.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run. Enable it in the test run settings.');

    const execution = await this.executions.findOne({ where: { id: dto.executionId, testRunId: runId } });
    if (!execution) throw new NotFoundException('Execution not found in this test run');
    const config = await this.settings.get(run.projectId);
    const sourceMode = dto.sourceMode ?? config.sourceMode;
    const workflow = run.automationConfig?.workflow ?? run.testSuiteWorkflow;
    // Preserve execution provenance when the run's workflow has since changed.
    const recordedRepository = Boolean(execution.githubRepoOwner && execution.githubRepoName);
    if (!recordedRepository && sourceMode === 'execution_commit') {
      throw new BadRequestException('Commit-based repair requires the repository recorded on the execution. Use latest-branch repair for workflow-derived context.');
    }
    const repositoryOwner = recordedRepository ? execution.githubRepoOwner! : run.project?.githubRepoOwner;
    const repositoryName = recordedRepository ? execution.githubRepoName! : workflow?.githubRepoName;
    if (!repositoryOwner || !repositoryName || !validRepairRepository(`${repositoryOwner}/${repositoryName}`)) {
      throw new BadRequestException('This execution has no valid GitHub repository. Configure a workflow on the test run.');
    }
    const sourceBranch = dto.baseBranch || config.baseBranch || execution.branch || run.automationConfig?.branch || run.branch || workflow?.defaultBranch;
    if (!sourceBranch || !validRepairBranch(sourceBranch)) throw new BadRequestException('The execution has no valid workflow branch. Set a repair base branch in project settings.');
    const executionCommit = execution.commit && /^[a-f\d]{40,64}$/i.test(execution.commit) ? execution.commit : null;
    const sourceCommit = sourceMode === 'latest_branch' ? null : executionCommit
      ?? (execution.githubRunId
        ? await this.githubService.getWorkflowRunHeadSha(
          run.projectId,
          repositoryName,
          execution.githubRunId,
          userId,
          repositoryOwner,
        )
        : null);
    if (sourceMode === 'execution_commit' && !sourceCommit) {
      throw new BadRequestException('The execution has no exact commit SHA or linked GitHub Actions run to resolve one from');
    }

    const itemIds = [...new Set(dto.itemIds)].sort((a, b) => a - b);
    if (!itemIds.length || itemIds.length > 20) throw new BadRequestException('Select between 1 and 20 failing cases per job');
    const selected = await this.items.find({
      where: { id: In(itemIds), testRunId: runId, testRunExecutionId: execution.id },
      relations: ['artifacts'],
    });
    selected.sort((left, right) => left.id - right.id);
    if (selected.length !== itemIds.length) {
      throw new BadRequestException('One or more selected cases do not belong to this execution');
    }
    if (selected.some((item) => item.executionStatus !== 'failed' && item.executionStatus !== 'error')) {
      throw new BadRequestException('Only failed or errored cases can be sent to repair');
    }

    const failures: AutomationRepairFailureSnapshot[] = selected.map((item) => ({
      itemId: item.id,
      refId: redact(item.tcRefId) ?? `CASE-${item.testCaseId}`,
      title: redact(item.snapshotTitle) ?? 'Failed scenario',
      outlineIndex: item.outlineIdx,
      steps: redactUnknown(item.snapshotStepsList ?? item.snapshotSteps),
      background: redact(item.snapshotBackground),
      tags: redactUnknown(item.snapshotTags),
      errorLog: redact(item.errorLog),
      errorStack: redact(item.errorStack),
      stepStatuses: redactUnknown(item.stepStatuses),
      attachments: redactUnknown((item.artifacts ?? []).map((artifact) => ({
        id: artifact.id,
        name: artifact.originalName,
        mimeType: artifact.mimeType,
        size: artifact.size,
        stepIndex: artifact.stepIndex,
        stepKey: artifact.stepKey,
      }))),
    }));

    const decisionContext = await this.contexts.build(run, execution, failures, `${repositoryOwner}/${repositoryName}`);
    if (parentJobId) {
      const parent = await this.jobs.findOneBy({ id: parentJobId, testRunId: runId, executionId: execution.id });
      if (!parent) throw new BadRequestException('Follow-up source does not belong to this execution');
      if ((parent.decisionContext?.context?.revision ?? 'none') === (decisionContext.context?.revision ?? 'none')) {
        decisionContext.sources.push(...(parent.decisionContext?.sources ?? []).filter(source => source.kind === 'clarification' && source.itemIds.some(id => itemIds.includes(id))).map(source => ({ ...source, itemIds: source.itemIds.filter(id => itemIds.includes(id)) })));
      }
    }
    const dedupeKey = createHash('sha256')
      .update(`${run.projectId}:${runId}:${execution.id}:${itemIds.join(',')}:${repositoryOwner}/${repositoryName}:${sourceMode}:${sourceBranch}:${sourceCommit ?? 'latest'}:${decisionContext.context?.revision ?? 'none'}:${parentJobId ?? ''}:${repairHash(decisionContext.sources.map(source => [source.id, source.contentHash]))}`)
      .digest('hex');
    const insert = await this.jobs.createQueryBuilder()
      .insert()
      .values({
        decisionContext: boundRepairSources(decisionContext), parentJobId: parentJobId ?? null,
        projectId: run.projectId,
        testRunId: runId,
        executionId: execution.id,
        createdByUserId: userId,
        dedupeKey,
        repositoryOwner,
        repositoryName,
        sourceCommit,
        sourceMode: sourceMode,
        executionCommit: executionCommit ?? (sourceMode === 'execution_commit' ? sourceCommit : null),
        sourceBranch,
        workflowFile: execution.githubWorkflowFile ?? workflow?.workflowFile,
        jobPlanYaml: redactRepairText(execution.jobPlanYaml ?? '', 30_000) || null,
        failures,
        status: 'queued',
        phase: 'queued',
        triage: null,
        statusMessage: 'Waiting for the repair worker',
      })
      .orIgnore()
      .execute();

    const insertedId = insert.identifiers[0]?.id as number | undefined;
    const job = insertedId
      ? await this.jobs.findOneByOrFail({ id: insertedId })
      : await this.jobs.findOne({
        where: { dedupeKey },
        order: { createdAt: 'DESC' },
      });
    if (!job) throw new ConflictException('A matching repair job could not be found after queueing');
    if (insertedId) {
      await this.events.insert({ jobId: job.id, phase: 'queued', message: 'Repair job queued from a failed test execution' });
    }
    return this.getForRun(runId, job.id, true);
  }

  async getForRun(runId: number, jobId: number, includePatch = true) {
    const job = await this.jobs.findOne({ where: { id: jobId, testRunId: runId } });
    if (!job) throw new NotFoundException('Repair job not found');
    const events = await this.events.find({ where: { jobId }, order: { createdAt: 'ASC' } });
    const attempts = await this.attempts.find({ where: { jobId }, order: { attemptNumber: 'ASC' } });
    const reviews = await this.dataSource.getRepository(AutomationRepairReview).find({ where: { jobId }, order: { id: 'ASC' } });
    return { ...this.toPublicJob(job, includePatch), events, attempts, reviews, proposalDigest: repairHash(job.patchDiff ?? '') };
  }

  async retryForRun(runId: number, jobId: number) {
    const job = await this.jobs.findOneBy({ id: jobId, testRunId: runId });
    if (!job) throw new NotFoundException('Repair job not found');
    const run = await this.runs.findOne({ where: { id: runId } });
    if (!run?.repairAgentEnabled) throw new BadRequestException('Enable repair agent for this run before retrying');
    if (!job.decisionContext) throw new BadRequestException('Start a new investigation to use evidence-based triage for this legacy job');
    const updated = await this.jobs.update({ id: jobId, testRunId: runId, status: In(['failed', 'needs_human', 'cancelled']) }, {
      status: 'queued', phase: 'queued', recoveryCount: 0, statusMessage: 'Waiting for the repair worker to start a new attempt',
      workerId: null, leaseToken: null, leaseExpiresAt: null, finishedAt: null, diagnosis: null, patchDiff: null,
      result: null, triage: null, errorMessage: null, publicationStatus: 'off', publicationError: null,
    });
    if (!updated.affected) throw new ConflictException('Only unsuccessful or cancelled investigations can be retried');
    await this.events.insert({ jobId, phase: 'queued', message: 'Explicit investigation retry queued; previous attempt history retained' });
    return this.getForRun(runId, jobId);
  }

  async claim(dto: ClaimAutomationRepairJobDto) {
    if (dto.protocolVersion !== 2) throw new BadRequestException('Deploy the evidence-based protocol v2 worker before claiming jobs');
    if (dto.allowedRepository && dto.allowedRepositories !== undefined) throw new BadRequestException('Specify one repository capability format');
    const allowedRepositories = dto.allowedRepository ? [dto.allowedRepository] : dto.allowedRepositories?.length ? dto.allowedRepositories : null;
    if (allowedRepositories?.some((repo) => !validRepairRepository(repo))) throw new BadRequestException('Invalid worker repository capability');
    const assignment = this.workerPolicy.assignment();
    const effectiveRepositories = assignment.repositories
      ? assignment.repositories.filter((repo) => !allowedRepositories || allowedRepositories.some((allowed) => allowed.toLowerCase() === repo.toLowerCase()))
      : allowedRepositories;
    if (effectiveRepositories?.length === 0) throw new BadRequestException('Worker capability has no overlap with its server assignment');
    await this.settings.recordWorker(dto.workerId, effectiveRepositories);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AutomationRepairJob);
      const now = new Date();
      const job = await repository.createQueryBuilder('job')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where(
          '(job.status = :queued OR (job.status = :running AND (job.leaseExpiresAt < :now OR job.leaseExpiresAt IS NULL)))',
          { queued: 'queued', running: 'running', now },
        )
        .andWhere('job.projectId IN (:...projectIds)', { projectIds: assignment.projectIds })
        .andWhere(effectiveRepositories ? `LOWER(job."repositoryOwner" || '/' || job."repositoryName") IN (:...repositories)` : '1=1', { repositories: effectiveRepositories?.map((repo) => repo.toLowerCase()) })
        .andWhere('EXISTS (SELECT 1 FROM test_runs r WHERE r.id = job."testRunId" AND r."repairAgentEnabled" = true)')
        .orderBy('job.createdAt', 'ASC')
        .getOne();
      if (!job) return null;
      const stale = job.decisionContext ? await this.contexts.check(job.decisionContext.context, job.projectId, `${job.repositoryOwner}/${job.repositoryName}`) : ['Start a new investigation to use evidence-based triage for this legacy job'];
      if (stale.length) {
        if (job.status === 'running' && job.attemptCount > 0) await manager.getRepository(AutomationRepairAttempt).update({ jobId: job.id, attemptNumber: job.attemptCount }, { status: 'needs_human', phase: 'finished', finishedAt: now, diagnosis: stale.join(' ') });
        await repository.update(job.id, { status: 'needs_human', phase: 'finished', statusMessage: stale.join(' '), leaseToken: null, leaseExpiresAt: null, publicationStatus: 'off', finishedAt: now });
        return null;
      }

      if (job.status === 'running' && (job.recoveryCount ?? 0) >= MAX_AUTOMATIC_RECOVERIES) {
        const diagnosis = 'Worker lease expired after two automatic recoveries. Automatic retries stopped; review the worker before explicitly retrying.';
        await manager.getRepository(AutomationRepairAttempt).update({ jobId: job.id, attemptNumber: job.attemptCount }, { status: 'failed', phase: 'finished', finishedAt: now, diagnosis });
        Object.assign(job, { status: 'failed', phase: 'finished', statusMessage: diagnosis, diagnosis, errorMessage: diagnosis,
          leaseToken: null, leaseExpiresAt: null, finishedAt: now, publicationStatus: 'off' });
        await repository.save(job);
        await manager.getRepository(AutomationRepairJobEvent).insert({ jobId: job.id, phase: 'finished', message: diagnosis });
        return null;
      }
      if (job.status === 'running') job.recoveryCount = (job.recoveryCount ?? 0) + 1;
      if (job.status === 'running' && job.attemptCount > 0) {
        await manager.getRepository(AutomationRepairAttempt).update({ jobId: job.id, attemptNumber: job.attemptCount }, {
          status: 'failed', phase: 'finished', finishedAt: now, diagnosis: 'Worker lease expired before this attempt completed',
        });
      }
      job.triage = null;
      job.result = null;
      job.status = 'running';
      job.phase = 'preparing';
      job.statusMessage = 'Worker claimed the job and is preparing an isolated checkout';
      job.workerId = dto.workerId;
      job.leaseToken = randomUUID();
      job.leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
      job.heartbeatAt = now;
      job.attemptCount += 1;
      await repository.save(job);
      await manager.getRepository(AutomationRepairAttempt).insert({
        jobId: job.id, attemptNumber: job.attemptCount, workerId: job.workerId, startedAt: now,
        status: 'running', phase: 'preparing', sourceCommit: job.sourceCommit,
        decisionContext: job.decisionContext, revision: job.revision,
        runtimeMetadata: dto.runtimeMetadata ? redactUnknown(dto.runtimeMetadata) : null,
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({
        jobId: job.id,
        phase: 'preparing',
        message: 'Repair worker claimed the job',
      });
      return {
        id: job.id,
        leaseToken: job.leaseToken,
        attemptCount: job.attemptCount,
        repository: `${job.repositoryOwner}/${job.repositoryName}`,
        sourceCommit: job.sourceCommit,
        sourceMode: job.sourceMode,
        executionCommit: job.executionCommit,
        sourceBranch: job.sourceBranch,
        failures: job.failures,
        workflowFile: job.workflowFile,
        jobPlanYaml: job.jobPlanYaml,
        protocolVersion: 2, decisionContext: job.decisionContext, revision: job.revision,
        triageRequired: true,
        leaseDurationMs: LEASE_MS,
      };
    });
  }

  async heartbeat(jobId: number, dto: HeartbeatAutomationRepairJobDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (job.workerId) await this.settings.recordWorker(job.workerId);
    const now = new Date();
    if (['investigating', 'proposing_patch'].includes(dto.phase) && !permitsAutomationRepair(job.triage)) {
      throw new ConflictException('Read-only triage must authorize automation repair before code investigation or edits');
    }
    if (dto.resolvedCommit) {
      if (dto.phase !== 'preparing') throw new BadRequestException('Checkout SHA can only be reported during preparation');
      if (job.sourceCommit && job.sourceCommit.toLowerCase() !== dto.resolvedCommit.toLowerCase()) {
        throw new ConflictException('The checkout SHA does not match the pinned repair revision');
      }
    }
    const leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
    await this.dataSource.transaction(async (manager) => {
      const updated = await manager.getRepository(AutomationRepairJob).update({ id: job.id, status: 'running', leaseToken: dto.leaseToken, leaseExpiresAt: MoreThan(now),
        ...(dto.resolvedCommit ? { sourceCommit: Raw((column) => `(${column} IS NULL OR LOWER(${column}) = :pin)`, { pin: dto.resolvedCommit.toLowerCase() }) } : {}),
      }, {
        phase: dto.phase,
        statusMessage: redact(dto.message ?? phaseMessage(dto.phase)),
        heartbeatAt: now,
        leaseExpiresAt,
        ...(dto.resolvedCommit ? { sourceCommit: dto.resolvedCommit } : {}),
      });
      if (!updated.affected) throw new ConflictException('Repair worker lease was lost before the heartbeat');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: job.attemptCount }, { phase: dto.phase, ...(dto.resolvedCommit ? { sourceCommit: dto.resolvedCommit } : {}) });
      if (dto.message) {
        await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: dto.phase, message: redact(dto.message) ?? phaseMessage(dto.phase) });
      }
    });
    return { ok: true, leaseExpiresAt };
  }

  async complete(jobId: number, dto: CompleteAutomationRepairJobDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (!permitsAutomationRepair(job.triage) && (dto.status !== 'failed' || dto.patchDiff)) {
      throw new ConflictException('Triage has not authorized automation repair or a patch');
    }
    if (dto.status === 'patch_ready' && !dto.patchDiff?.trim()) {
      throw new BadRequestException('A patch-ready job must include a non-empty patch');
    }
    if (dto.status === 'patch_ready' && dto.proposedClassification !== 'automation_defect') throw new BadRequestException('The repair report must still identify an automation defect to accept a patch');
    if (dto.status === 'patch_ready' && !job.sourceCommit) throw new BadRequestException('Report the checked-out commit before submitting a patch');
    const concerns = repairPatchIntentConcerns(dto.patchDiff ?? '');
    if (dto.status === 'patch_ready' && concerns.length) { dto = { ...dto, status: 'needs_human', diagnosis: concerns.join(' ') }; }
    const config = await this.settings.get(job.projectId);
    const now = new Date();
    job.status = dto.status;
    job.phase = 'finished';
    job.statusMessage = dto.status === 'patch_ready'
      ? 'Codex prepared an unvalidated patch for review'
      : dto.status === 'needs_human'
        ? 'Codex could not prepare a patch that is ready for review'
        : 'The repair worker could not complete this job';
    job.diagnosis = redact(dto.diagnosis) ?? '';
    job.patchDiff = dto.patchDiff ?? null;
    const usage = { ...job.result?.usage, ...dto.usage };
    for (const phase of Object.values(usage)) {
      if (phase && phase.cachedInputTokens > phase.inputTokens) throw new BadRequestException('Cached tokens cannot exceed input tokens');
    }
    job.result = {
      ...(Object.keys(usage).length ? { usage } : {}),
      report: redact(dto.report ?? dto.diagnosis) ?? '',
      validation: 'not_run',
      changedPaths: extractChangedPaths(dto.patchDiff ?? ''),
      proposedClassification: dto.proposedClassification ?? 'unknown',
      ...(job.triage ? { triage: job.triage } : {}),
    };
    job.errorMessage = dto.status === 'failed' ? job.diagnosis : null;
    job.leaseToken = null;
    job.leaseExpiresAt = null;
    job.heartbeatAt = now;
    job.finishedAt = now;
    job.publicationStatus = !job.publicationBlocked && dto.status === 'patch_ready' && config.evidenceProtocolReady === true && config.autoPublishDraft && config.publisherTokenConfigured ? 'pending' : 'off';
    await this.dataSource.transaction(async (manager) => {
      const updated = await manager.getRepository(AutomationRepairJob).update({ id: job.id, status: 'running', leaseToken: dto.leaseToken, leaseExpiresAt: MoreThan(now) }, {
        status: job.status, phase: job.phase, statusMessage: job.statusMessage, diagnosis: job.diagnosis, patchDiff: job.patchDiff,
        result: job.result, errorMessage: job.errorMessage, leaseToken: null, leaseExpiresAt: null, heartbeatAt: now,
        finishedAt: now, publicationStatus: job.publicationStatus,
      });
      if (!updated.affected) throw new ConflictException('Repair worker lease was lost before completion');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: job.attemptCount }, { status: job.status, phase: 'finished', finishedAt: now,
        sourceCommit: job.sourceCommit, sessionId: redact(dto.sessionId), diagnosis: job.diagnosis, patchDiff: job.patchDiff, result: job.result,
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: 'finished', message: job.statusMessage });
    });
    return this.getForRun(job.testRunId, job.id, true);
  }

  async jobForWorkerEvidence(jobId: number, leaseToken: string) {
    return this.requireLease(jobId, leaseToken);
  }

  async submitTriage(jobId: number, dto: SubmitAutomationRepairTriageDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (job.triage) throw new ConflictException('Triage was already submitted for this attempt');
    let triage: AutomationRepairTriage;
    try {
      if (!job.decisionContext) throw new Error('Legacy job needs a new investigation');
      const stale = await this.contexts.check(job.decisionContext.context, job.projectId, `${job.repositoryOwner}/${job.repositoryName}`);
      triage = validateRepairAssessments(parseRepairTriage(redactUnknown(dto.triage)), job.failures.map(f => f.itemId), { ...job.decisionContext, limitations: [...job.decisionContext.limitations, ...stale] });
    }
    catch (error) { throw new BadRequestException(redactRepairText(`Invalid triage report: ${error instanceof Error ? error.message : 'Malformed assessment'}`, 1000)); }
    triage.sessionId = redact(dto.sessionId);
    const repair = permitsAutomationRepair(triage);
    const now = new Date();
    const message = repair ? 'Triage identified an automation defect; code repair is authorized'
      : triage.action === 'already_fixed' ? 'Already fixed in the selected baseline; no patch or PR is needed'
      : triage.action === 'retry' ? 'Retry recommended with reasoning; no scenario rerun was started'
      : triage.action === 'investigate' ? 'Investigation recommended; no automation edits were made'
      : 'More evidence is needed; no automation edits were made';
    if (dto.usage && Object.values(dto.usage).some((usage) => usage && usage.cachedInputTokens > usage.inputTokens)) throw new BadRequestException('Cached tokens cannot exceed input tokens');
    const result = { ...(dto.usage ? { usage: dto.usage } : {}), report: triage.reasoning, validation: 'not_run' as const, changedPaths: [], triage };
    await this.dataSource.transaction(async (manager) => {
      const updated = await manager.getRepository(AutomationRepairJob).update({ id: jobId, status: 'running', leaseToken: dto.leaseToken,
        leaseExpiresAt: MoreThan(now), triage: IsNull() }, {
        triage, result, phase: repair ? 'investigating' : 'finished', statusMessage: message,
        ...(repair ? {} : { status: 'triaged', diagnosis: triage.reasoning, finishedAt: now, leaseToken: null, leaseExpiresAt: null, publicationStatus: 'off' }),
      });
      if (!updated.affected) throw new ConflictException('The triage attempt lost its worker lease or was already classified');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: job.attemptCount }, {
        result, sessionId: redact(dto.sessionId), phase: repair ? 'investigating' : 'finished', diagnosis: triage.reasoning,
        ...(repair ? {} : { status: 'triaged', finishedAt: now }),
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: repair ? 'investigating' : 'finished', message });
    });
    return { decision: repair ? 'repair' : 'stop', triage };
  }

  private async requireLease(jobId: number, token: string) {
    const job = await this.jobs.findOneBy({ id: jobId });
    if (!job) throw new NotFoundException('Repair job not found');
    this.workerPolicy.assertJob(job);
    if (job.status !== 'running' || !job.leaseToken || job.leaseToken !== token) {
      throw new ConflictException('Repair worker lease is missing, expired, or no longer owns this job');
    }
    if (!job.leaseExpiresAt || job.leaseExpiresAt.getTime() <= Date.now()) {
      throw new ConflictException('Repair worker lease expired');
    }
    const run = await this.runs.findOne({ where: { id: job.testRunId } });
    if (!run?.repairAgentEnabled) {
      await this.dataSource.transaction(async (manager) => {
        const updated = await manager.getRepository(AutomationRepairJob).update({ id: job.id, status: 'running', leaseToken: token }, { status: 'cancelled', phase: 'finished',
          statusMessage: 'Repair cancelled because the agent was turned off for this test run', finishedAt: new Date(), leaseToken: null, leaseExpiresAt: null });
        if (!updated.affected) throw new ConflictException('Repair worker lease was lost before cancellation');
        await manager.getRepository(AutomationRepairAttempt).update({ jobId: job.id, attemptNumber: job.attemptCount }, { status: 'cancelled', phase: 'finished', finishedAt: new Date(), diagnosis: 'Run opted out of repairs' });
        await manager.getRepository(AutomationRepairJobEvent).insert({ jobId: job.id, phase: 'finished', message: 'Repair stopped after the agent was turned off for this test run' });
      });
      throw new ConflictException('Repair agent was turned off for this test run');
    }
    return job;
  }

  private toPublicJob(job: AutomationRepairJob, includePatch: boolean) {
    const { leaseToken: _leaseToken, publicationLeaseToken: _publicationLeaseToken, ...publicJob } = job;
    return includePatch ? publicJob : { ...publicJob, patchDiff: undefined, failures: undefined, decisionContext: undefined, revision: undefined, triage: publicJob.triage ? { ...publicJob.triage, cases: undefined } : null };
  }
}

function redact(value: string | null | undefined): string | null {
  if (!value) return null;
  return redactRepairText(value, MAX_FAILURE_TEXT);
}

function redactUnknown(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value === '' ? '' : redact(value);
  if (Array.isArray(value)) return depth >= 8 ? '[TRUNCATED]' : value.slice(0, 200).map((entry) => redactUnknown(entry, depth + 1));
  if (value && typeof value === 'object') {
    if (depth >= 8) return '[TRUNCATED]';
    return Object.fromEntries(Object.entries(value).slice(0, 200).map(([key, entry]) => [key, redactUnknown(entry, depth + 1)]));
  }
  return value;
}

function extractChangedPaths(patch: string): string[] {
  const paths = new Set<string>();
  for (const line of patch.split('\n')) {
    const match = line.match(/^diff --git a\/(.+) b\/(.+)$/);
    if (match) paths.add(match[2]);
  }
  return [...paths].slice(0, 200);
}

function phaseMessage(phase: AutomationRepairPhase): string {
  switch (phase) {
    case 'preparing': return 'Preparing a clean checkout at the selected repair revision';
    case 'triaging': return 'Classifying recorded failure evidence before any code edits';
    case 'investigating': return 'Codex is investigating the selected failure evidence';
    case 'proposing_patch': return 'Codex is preparing a code change for review';
    case 'queued': return 'Waiting for the repair worker';
    case 'finished': return 'Repair job finished';
  }
}
