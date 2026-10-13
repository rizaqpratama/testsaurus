import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, In, Repository } from 'typeorm';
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
import { ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, HeartbeatAutomationRepairJobDto } from './dto/automation-repair-worker.dto';
import { GithubService } from '../github/github.service';
import { validRepairRepository } from './automation-repair-repository';
import { validRepairBranch, AutomationRepairSettingsService } from './automation-repair-settings.service';

const LEASE_MS = 90_000;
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
  ) {
    const run = await this.runs.findOne({ where: { id: runId }, relations: ['project', 'automationConfig', 'automationConfig.workflow', 'testSuiteWorkflow'] });
    if (!run) throw new NotFoundException('Test run not found');
    if (run.executionMode !== 'automated') throw new BadRequestException('Repair jobs require an automated test run');
    if (!run.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run. Enable it in the test run settings.');

    const execution = await this.executions.findOne({ where: { id: dto.executionId, testRunId: runId } });
    if (!execution) throw new NotFoundException('Execution not found in this test run');
    const config = await this.settings.get(run.projectId);
    const workflow = run.automationConfig?.workflow ?? run.testSuiteWorkflow;
    // Preserve execution provenance when the run's workflow has since changed.
    const recordedRepository = Boolean(execution.githubRepoOwner && execution.githubRepoName);
    if (!recordedRepository && config.sourceMode === 'execution_commit') {
      throw new BadRequestException('Commit-based repair requires the repository recorded on the execution. Use latest-branch repair for workflow-derived context.');
    }
    const repositoryOwner = recordedRepository ? execution.githubRepoOwner! : run.project?.githubRepoOwner;
    const repositoryName = recordedRepository ? execution.githubRepoName! : workflow?.githubRepoName;
    if (!repositoryOwner || !repositoryName || !validRepairRepository(`${repositoryOwner}/${repositoryName}`)) {
      throw new BadRequestException('This execution has no valid GitHub repository. Configure a workflow on the test run.');
    }
    const sourceBranch = config.baseBranch || execution.branch || run.automationConfig?.branch || run.branch || workflow?.defaultBranch;
    if (!sourceBranch || !validRepairBranch(sourceBranch)) throw new BadRequestException('The execution has no valid workflow branch. Set a repair base branch in project settings.');
    const executionCommit = execution.commit && /^[a-f\d]{40,64}$/i.test(execution.commit) ? execution.commit : null;
    const sourceCommit = config.sourceMode === 'latest_branch' ? null : executionCommit
      ?? (execution.githubRunId
        ? await this.githubService.getWorkflowRunHeadSha(
          run.projectId,
          repositoryName,
          execution.githubRunId,
          userId,
          repositoryOwner,
        )
        : null);
    if (config.sourceMode === 'execution_commit' && !sourceCommit) {
      throw new BadRequestException('The execution has no exact commit SHA or linked GitHub Actions run to resolve one from');
    }

    const itemIds = [...new Set(dto.itemIds)].sort((a, b) => a - b);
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
      refId: item.tcRefId ?? `CASE-${item.testCaseId}`,
      title: item.snapshotTitle ?? 'Failed scenario',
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

    const dedupeKey = createHash('sha256')
      .update(`${run.projectId}:${runId}:${execution.id}:${itemIds.join(',')}:${repositoryOwner}/${repositoryName}:${config.sourceMode}:${sourceBranch}:${sourceCommit ?? 'latest'}`)
      .digest('hex');
    const insert = await this.jobs.createQueryBuilder()
      .insert()
      .values({
        projectId: run.projectId,
        testRunId: runId,
        executionId: execution.id,
        createdByUserId: userId,
        dedupeKey,
        repositoryOwner,
        repositoryName,
        sourceCommit,
        sourceMode: config.sourceMode,
        executionCommit: executionCommit ?? (config.sourceMode === 'execution_commit' ? sourceCommit : null),
        sourceBranch,
        workflowFile: execution.githubWorkflowFile ?? workflow?.workflowFile,
        jobPlanYaml: execution.jobPlanYaml,
        failures,
        status: 'queued',
        phase: 'queued',
        statusMessage: 'Waiting for the repair worker',
      })
      .orIgnore()
      .execute();

    const insertedId = insert.identifiers[0]?.id as number | undefined;
    const job = insertedId
      ? await this.jobs.findOneByOrFail({ id: insertedId })
      : await this.jobs.findOne({
        where: { dedupeKey, status: In(['queued', 'running']) },
        order: { createdAt: 'DESC' },
      });
    if (!job) throw new ConflictException('A matching repair job could not be found after queueing');
    if (insert.identifiers.length > 0) {
      await this.events.insert({ jobId: job.id, phase: 'queued', message: 'Repair job queued from a failed test execution' });
    }
    return this.getForRun(runId, job.id, true);
  }

  async getForRun(runId: number, jobId: number, includePatch = true) {
    const job = await this.jobs.findOne({ where: { id: jobId, testRunId: runId } });
    if (!job) throw new NotFoundException('Repair job not found');
    const events = await this.events.find({ where: { jobId }, order: { createdAt: 'ASC' } });
    return { ...this.toPublicJob(job, includePatch), events };
  }

  async claim(dto: ClaimAutomationRepairJobDto) {
    if (dto.allowedRepository && dto.allowedRepositories !== undefined) throw new BadRequestException('Specify one repository capability format');
    const allowedRepositories = dto.allowedRepository ? [dto.allowedRepository] : dto.allowedRepositories?.length ? dto.allowedRepositories : null;
    if (allowedRepositories?.some((repo) => !validRepairRepository(repo))) throw new BadRequestException('Invalid worker repository capability');
    await this.settings.recordWorker(dto.workerId, allowedRepositories);
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(AutomationRepairJob);
      const now = new Date();
      const job = await repository.createQueryBuilder('job')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where(
          '(job.status = :queued OR (job.status = :running AND job.leaseExpiresAt < :now))',
          { queued: 'queued', running: 'running', now },
        )
        .andWhere(allowedRepositories ? `LOWER(job."repositoryOwner" || '/' || job."repositoryName") IN (:...repositories)` : '1=1', { repositories: allowedRepositories?.map((repo) => repo.toLowerCase()) })
        .andWhere('EXISTS (SELECT 1 FROM test_runs r WHERE r.id = job."testRunId" AND r."repairAgentEnabled" = true)')
        .orderBy('job.createdAt', 'ASC')
        .getOne();
      if (!job) return null;

      job.status = 'running';
      job.phase = 'preparing';
      job.statusMessage = 'Worker claimed the job and is preparing an isolated checkout';
      job.workerId = dto.workerId;
      job.leaseToken = randomUUID();
      job.leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
      job.heartbeatAt = now;
      job.attemptCount += 1;
      await repository.save(job);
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
      };
    });
  }

  async heartbeat(jobId: number, dto: HeartbeatAutomationRepairJobDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (job.workerId) await this.settings.recordWorker(job.workerId);
    const now = new Date();
    if (dto.resolvedCommit) {
      if (dto.phase !== 'preparing') throw new BadRequestException('Checkout SHA can only be reported during preparation');
      if (job.sourceCommit && job.sourceCommit.toLowerCase() !== dto.resolvedCommit.toLowerCase()) {
        throw new ConflictException('The checkout SHA does not match the pinned repair revision');
      }
    }
    const leaseExpiresAt = new Date(now.getTime() + LEASE_MS);
    await this.jobs.update(job.id, {
      phase: dto.phase,
      statusMessage: redact(dto.message ?? phaseMessage(dto.phase)),
      heartbeatAt: now,
      leaseExpiresAt,
      ...(dto.resolvedCommit ? { sourceCommit: dto.resolvedCommit } : {}),
    });
    if (dto.message) {
      await this.events.insert({ jobId, phase: dto.phase, message: redact(dto.message) ?? phaseMessage(dto.phase) });
    }
    return { ok: true, leaseExpiresAt };
  }

  async complete(jobId: number, dto: CompleteAutomationRepairJobDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (dto.status === 'patch_ready' && !dto.patchDiff?.trim()) {
      throw new BadRequestException('A patch-ready job must include a non-empty patch');
    }
    if (dto.status === 'patch_ready' && !job.sourceCommit) throw new BadRequestException('Report the checked-out commit before submitting a patch');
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
    job.result = {
      report: redact(dto.report ?? dto.diagnosis) ?? '',
      validation: 'not_run',
      changedPaths: extractChangedPaths(dto.patchDiff ?? ''),
    };
    job.errorMessage = dto.status === 'failed' ? job.diagnosis : null;
    job.leaseToken = null;
    job.leaseExpiresAt = null;
    job.heartbeatAt = now;
    job.finishedAt = now;
    job.publicationStatus = dto.status === 'patch_ready' && config.autoPublishDraft && config.publisherTokenConfigured ? 'pending' : 'off';
    await this.jobs.save(job);
    await this.events.insert({ jobId, phase: 'finished', message: job.statusMessage });
    return this.getForRun(job.testRunId, job.id, true);
  }

  private async requireLease(jobId: number, token: string) {
    const job = await this.jobs.findOneBy({ id: jobId });
    if (!job) throw new NotFoundException('Repair job not found');
    if (job.status !== 'running' || !job.leaseToken || job.leaseToken !== token) {
      throw new ConflictException('Repair worker lease is missing, expired, or no longer owns this job');
    }
    if (job.leaseExpiresAt && job.leaseExpiresAt.getTime() < Date.now()) {
      throw new ConflictException('Repair worker lease expired');
    }
    const run = await this.runs.findOne({ where: { id: job.testRunId } });
    if (!run?.repairAgentEnabled) {
      await this.jobs.update({ id: job.id, leaseToken: token }, { status: 'cancelled', phase: 'finished',
        statusMessage: 'Repair cancelled because the agent was turned off for this test run', finishedAt: new Date(), leaseToken: null, leaseExpiresAt: null });
      await this.events.insert({ jobId: job.id, phase: 'finished', message: 'Repair stopped after the agent was turned off for this test run' });
      throw new ConflictException('Repair agent was turned off for this test run');
    }
    return job;
  }

  private toPublicJob(job: AutomationRepairJob, includePatch: boolean) {
    const { leaseToken: _leaseToken, publicationLeaseToken: _publicationLeaseToken, ...publicJob } = job;
    return includePatch ? publicJob : { ...publicJob, patchDiff: undefined };
  }
}

function redact(value: string | null | undefined): string | null {
  if (!value) return null;
  return value
    .slice(0, MAX_FAILURE_TEXT)
    .replace(/(authorization\s*[:=]\s*bearer\s+)[^\s"']+/gi, '$1[REDACTED]')
    .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret)\s*[:=]\s*)[^\s"']+/gi, '$1[REDACTED]')
    .replace(/(gh[pousr]_[A-Za-z0-9_]{20,})/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]+/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/\bsk-[A-Za-z0-9_-]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]');
}

function redactUnknown(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return redact(value);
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
    case 'investigating': return 'Codex is investigating the selected failure evidence';
    case 'proposing_patch': return 'Codex is preparing a code change for review';
    case 'queued': return 'Waiting for the repair worker';
    case 'finished': return 'Repair job finished';
  }
}
