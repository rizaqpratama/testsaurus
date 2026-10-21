import { prepareRepairPass } from './automation-repair-revalidation';
import { acceptBuildCheckpoint, buildUsage, hasInvalidRepairUsage } from './automation-repair-build';
import { upsertProviderExecution, assertCheckpointExecution } from './automation-repair-provider-executions';
import { rankRepairEvidenceForCase } from './automation-repair-evidence-selection';
import { RepairBuildBatchDto, RepairBuildCheckpointDto } from './dto/automation-repair-build.dto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { DataSource, In, IsNull, Not, MoreThan, Raw, Repository, type EntityManager } from 'typeorm';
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
import { ClaimAutomationRepairJobDto, CompleteAutomationRepairJobDto, HeartbeatAutomationRepairJobDto, SubmitAutomationRepairTriageDto, RecordAutomationRepairExecutionDto } from './dto/automation-repair-worker.dto';
import { applyRepairTriageGate, permitsAutomationRepair, redactRepairText, type AutomationRepairTriage, type AutomationRepairCaseReservation, newRepairBuild, repairBuildProgress, buildDiagnosisComplete, buildWorkComplete, buildAllowsPublication, repairEligibleIds, normalizeCaseFindings, type RepairBuildState } from '@testsaurus/shared';
import { GithubService } from '../github/github.service';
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
  ) {}

  async listForRun(runId: number, executionId?: number) {
    const jobs = await this.jobs.find({
      where: { testRunId: runId, archivedToJobId: IsNull(), ...(executionId ? { executionId } : {}) },
      order: { createdAt: 'DESC' },
      take: 50,
    });
    return jobs.map((job) => this.toPublicJob(job));
  }

  async createForExecution(
    runId: number,
    userId: number,
    dto: CreateAutomationRepairJobDto,
    trigger: 'manual' | 'ingest' = 'manual',
    ingestManager?: EntityManager,
  ) {
    const runs = ingestManager?.getRepository(TestRun) ?? this.runs;
    const executions = ingestManager?.getRepository(TestRunExecution) ?? this.executions;
    const items = ingestManager?.getRepository(TestRunItem) ?? this.items;
    const jobRepo = ingestManager?.getRepository(AutomationRepairJob) ?? this.jobs;
    const run = await runs.findOne({ where: { id: runId }, relations: ['project', 'automationConfig', 'automationConfig.workflow', 'testSuiteWorkflow'] });
    if (!run) throw new NotFoundException('Test run not found');
    if (run.executionMode !== 'automated') throw new BadRequestException('Repair jobs require an automated test run');
    const existing = await jobRepo.findOne({ where: { testRunId: runId, executionId: dto.executionId, archivedToJobId: IsNull() } });
    if (existing) return this.getForRun(runId, existing.id, 0, ingestManager);
    if (!run.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run. Enable it in the test run settings.');
    if (dto.itemIds !== undefined) throw new BadRequestException('Investigate the complete build; case selection is no longer supported');
    const execution = await executions.findOne({ where: { id: dto.executionId, testRunId: runId } });
    if (!execution) throw new NotFoundException('Execution not found in this test run');
    if (!['failed', 'completed'].includes(execution.status) || !execution.finishedAt || !execution.repairReportsReadyAt) throw new BadRequestException('Wait for the build and its final results/evidence upload to complete');
    const failures = await items.find({ where: { testRunId: runId, testRunExecutionId: execution.id, executionStatus: In(['failed', 'error']) }, relations: ['artifacts'], order: { id: 'ASC' } });
    const children = await items.find({ where: { testRunId: runId, testRunExecutionId: execution.id, parentOutlineId: Not(IsNull()) }, select: ['parentOutlineId'] });
    const parents = new Set(children.map((entry) => entry.parentOutlineId).filter(Boolean));
    const selected = failures.filter((entry) => !parents.has(entry.id));
    selected.sort((left, right) => left.id - right.id);
    if (!selected.length) throw new BadRequestException('This build has no failed cases to investigate');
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

    const queue = async (manager: EntityManager) => {
      const locked = await manager.query('SELECT id FROM test_run_executions WHERE id = $1 AND "testRunId" = $2 FOR UPDATE', [execution.id, runId]);
      if (!locked.length) throw new NotFoundException('Execution not found in this test run');
      const jobRepository = manager.getRepository(AutomationRepairJob);
      const existing = await jobRepository.findOne({ where: { executionId: execution.id, testRunId: runId, archivedToJobId: IsNull() } });
      if (existing) return existing.id;
      const eventRepository = manager.getRepository(AutomationRepairJobEvent);
      const failures: AutomationRepairFailureSnapshot[] = selected.map((item) => ({
        itemId: item.id,
        testCaseId: item.testCaseId,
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

      const dedupeKey = createHash('sha256')
        .update(`${run.projectId}:${runId}:${execution.id}:${selected.map((item) => item.id).join(',')}:${repositoryOwner}/${repositoryName}:${sourceMode}:${sourceBranch}:${sourceCommit ?? 'latest'}`)
        .digest('hex');
      const insert = await jobRepository.createQueryBuilder()
        .insert()
        .values({
          protocolVersion: 2, trigger, buildState: newRepairBuild(selected.map((item) => item.id)),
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
        .execute();

      const insertedId = insert.identifiers[0]?.id as number | undefined;
      if (!insertedId) throw new ConflictException('The investigation could not be queued');
      const job = await jobRepository.findOneByOrFail({ id: insertedId });
      await eventRepository.insert({ jobId: job.id, phase: 'queued', message: 'Complete build investigation queued' });
      return job.id;
    };
    const id = ingestManager ? await queue(ingestManager) : await this.dataSource.transaction(queue);
    return this.getForRun(runId, id, 0, ingestManager);
  }

  async getForRun(runId: number, jobId: number, offset = 0, manager?: EntityManager) {
    const jobRepo = manager?.getRepository(AutomationRepairJob) ?? this.jobs;
    const job = await jobRepo.findOne({ where: { id: jobId, testRunId: runId } });
    if (!job) throw new NotFoundException('Repair job not found');
    if (job.archivedToJobId) return this.getForRun(runId, job.archivedToJobId, offset, manager);
    const historicalJobs = job.protocolVersion === 1 ? await jobRepo.find({ where: { testRunId: runId, archivedToJobId: job.id }, select: ['id','status','diagnosis'], order: { id: 'ASC' } }) : [];
    const events = await (manager?.getRepository(AutomationRepairJobEvent) ?? this.events).find({ where: { jobId }, order: { createdAt: 'ASC' } });
    const attempts = await (manager?.getRepository(AutomationRepairAttempt) ?? this.attempts).find({ where: { jobId }, order: { attemptNumber: 'ASC' } });
    const execution = await (manager?.getRepository(TestRunExecution) ?? this.executions).findOne({ where: { id: job.executionId, testRunId: runId } });
    const savedCases = (job.failures ?? []).slice(offset, offset + 50);
    const records = savedCases.length ? await (manager?.getRepository(TestRunItem) ?? this.items).find({ where: { id: In(savedCases.map((item) => item.itemId)), testRunId: runId, testRunExecutionId: job.executionId }, relations: ['artifacts'] }) : [];
    const executionIndex = execution?.executionIndex ?? null;
    const cases = this.publicCases({ ...job, failures: savedCases }).map((entry) => {
      const item = records.find((record) => record.id === entry.itemId);
      const testCaseId = item?.testCaseId ?? savedCases.find((saved) => saved.itemId === entry.itemId)?.testCaseId;
      const query = new URLSearchParams({ build: String(executionIndex), repairJob: String(job.id), item: String(entry.itemId) });
      return { ...entry, resultsPath: executionIndex && testCaseId ? `/projects/${job.projectId}/test-runs/${runId}/test-cases/${testCaseId}?${query}` : null,
        artifacts: entry.artifacts.map((artifact) => {
          const current = item?.artifacts?.find((record) => record.id === artifact.id);
          return { ...artifact, path: current ? `/api/artifacts/${current.storedName.split('/').map(encodeURIComponent).join('/')}` : null };
        }) };
    });
    return { ...this.toPublicJob(job), executionIndex, cases, historicalJobs, caseOffset: offset, hasMoreCases: offset + cases.length < (job.failures?.length ?? 0), events, attempts: attempts.map(({ patchDiff: _patchDiff, runtimeMetadata, ...attempt }) => {
      const { debugTrace: _debugTrace, ...metadata } = runtimeMetadata ?? {};
      return { ...attempt, runtimeMetadata: runtimeMetadata ? { ...metadata,
        ...(metadata.executions ? { executions: metadata.executions.map(record=>record.status==='started' && attempt.status!=='running'
          ? {...record,status:'interrupted' as const} : record) } : {}) } : null };
    }) };
  }

  async retryForRun(runId: number, jobId: number) {
    return this.dataSource.transaction(async manager => {
      const repo=manager.getRepository(AutomationRepairJob);
      const job=await repo.createQueryBuilder('job').setLock('pessimistic_write')
        .where('job.id = :id AND job."testRunId" = :runId',{id:jobId,runId}).getOne();
      if(!job || job.archivedToJobId)throw new NotFoundException('Repair job not found');
      const state=job.buildState;
      const preparation=state?.stage==='repair';
      const reviewed=state?.reviewedBatches;
      const reviewedComplete=Boolean(preparation && reviewed?.length
        && reviewed.length===state.batches.length
        && reviewed.every((batch,index)=>batch.index===state.batches[index].index
          && batch.itemIds.length===state.batches[index].itemIds.length
          && batch.itemIds.every((id,itemIndex)=>id===state.batches[index].itemIds[itemIndex])
          && batch.findings.length===batch.itemIds.length
          && new Set(batch.findings.map(finding=>finding.itemId)).size===batch.itemIds.length
          && batch.findings.every(finding=>batch.itemIds.includes(finding.itemId))));
      // Retry only an unaccepted report. Failed preparation reassessment keeps
      // the original QA review, but cannot replay accepted findings, edits or
      // publication in the current pass.
      if(job.status!=='failed' || job.protocolVersion!==2 || (!preparation && state?.stage!=='review')
        || !state.batches.length || state.batches.some(batch=>batch.findings.length || batch.outcomes.length || batch.repaired)
        || (preparation ? !reviewedComplete || !job.sourceCommit : state.reviewedBatches?.some(batch=>batch.findings.length))
        || state.patchChecksum || job.patchDiff
        || job.triage || job.publicationRequestedAt || job.pullRequestUrl || job.publicationStatus!=='off'
        || job.publicationCommit || job.publicationLeaseToken
        || !job.errorMessage?.startsWith('OpenCode returned an invalid structured report')) {
        throw new ConflictException('Each failed case can be investigated once per build. Only a failed report with no accepted findings or changes can be retried.');
      }
      const run=await this.runs.findOne({where:{id:runId}});
      if(!run?.repairAgentEnabled)throw new BadRequestException('Repair agent is off for this test run');
      this.workerPolicy.assertJob(job);
      if(preparation && !(await this.settings.get(job.projectId)).publishingConfigured)
        throw new BadRequestException('Draft PR publishing is not configured. Ask the platform administrator to configure GitHub publishing.');
      job.buildState={...state,startedAt:undefined,providerSelection:undefined};
      Object.assign(job,{status:'queued',phase:'queued',finishedAt:null,errorMessage:null,diagnosis:null,result:null,
        leaseToken:null,leaseExpiresAt:null,heartbeatAt:null,workerId:null,recoveryCount:0,
        publicationRequestedAt:preparation ? new Date() : null,publicationError:null,
        statusMessage:preparation
          ? 'QA requested another fix preparation attempt after report validation failed; the original review is preserved'
          : 'QA requested another attempt after report validation failed; no findings had been accepted'});
      await repo.save(job);
      await manager.getRepository(AutomationRepairJobEvent).insert({jobId,phase:'queued',message:job.statusMessage});
      return {id:job.id,status:job.status};
    });
  }

  /** Returns true when the QA request queues preparation, false for an existing patch. */
  async requestFixForRun(runId: number, jobId: number): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(AutomationRepairJob);
      const job = await repo.createQueryBuilder('job').setLock('pessimistic_write')
        .where('job.id = :id AND job."testRunId" = :runId', { id: jobId, runId }).getOne();
      if (!job || job.archivedToJobId) throw new NotFoundException('Repair job not found');
      if (job.status === 'patch_ready') return false;
      // Duplicate clicks, including a finished blocked preparation, cannot create
      // another attempt or erase the recorded QA request.
      if (job.buildState?.stage === 'repair') return true;
      if (job.protocolVersion !== 2 || job.status !== 'triaged' || !job.buildState || !buildDiagnosisComplete(job.buildState))
        throw new ConflictException('Wait for the complete investigation summary before requesting a draft PR');
      if (!job.buildState.batches.some((batch) => repairEligibleIds(batch).length > 0))
        throw new ConflictException('No automation fix was recommended by the completed investigation. Review the case findings and evidence for next actions.');
      const run = await this.runs.findOne({ where: { id: runId } });
      if (!run?.repairAgentEnabled) throw new BadRequestException('Repair agent is off for this test run');
      const config = await this.settings.get(job.projectId);
      if (!config.publishingConfigured) throw new BadRequestException('Draft PR publishing is not configured. Ask the platform administrator to configure GitHub publishing.');
      if (!job.sourceCommit) throw new BadRequestException('The reviewed source revision must be recorded before preparing a fix');
      const now = new Date();
      job.buildState = prepareRepairPass(job);
      job.status = 'queued'; job.phase = 'queued'; job.finishedAt = null;
      job.statusMessage = 'QA requested fix preparation and a draft PR';
      job.publicationRequestedAt = now; job.publicationStatus = 'off'; job.publicationError = null;
      job.recoveryCount = 0; job.errorMessage = null;
      job.leaseToken = null; job.leaseExpiresAt = null;
      await repo.save(job);
      await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: 'queued', message: job.statusMessage });
      return true;
    });
  }

  async claim(dto: ClaimAutomationRepairJobDto) {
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
        .andWhere('job."archivedToJobId" IS NULL AND job."protocolVersion" <= :protocol', { protocol: dto.protocolVersion ?? 1 })
        .andWhere("COALESCE((job.\"buildState\"->>'optimizationVersion')::int, 0) <= :optimization", { optimization: dto.runtimeMetadata?.repairOptimizationVersion ?? 0 })
        .andWhere('job.projectId IN (:...projectIds)', { projectIds: assignment.projectIds })
        .andWhere(effectiveRepositories ? `LOWER(job."repositoryOwner" || '/' || job."repositoryName") IN (:...repositories)` : '1=1', { repositories: effectiveRepositories?.map((repo) => repo.toLowerCase()) })
        .andWhere('EXISTS (SELECT 1 FROM test_runs r WHERE r.id = job."testRunId" AND r."repairAgentEnabled" = true)')
        .orderBy('job.createdAt', 'ASC')
        .addOrderBy('job.id','ASC')
        .limit(1)
        .getOne();
      if (!job) return null;

      if (job.status === 'running' && (job.recoveryCount ?? 0) >= MAX_AUTOMATIC_RECOVERIES) {
        const diagnosis = 'Worker lease expired after two automatic recoveries. Automatic recovery stopped; review the worker and use the saved report or local-agent prompt.';
        await this.finalizeExpiredAttempt(manager, job.id, job.attemptCount, now, diagnosis);
        Object.assign(job, { status: 'failed', phase: 'finished', statusMessage: diagnosis, diagnosis, errorMessage: diagnosis,
          leaseToken: null, leaseExpiresAt: null, finishedAt: now, publicationStatus: 'off' });
        await repository.save(job);
        await manager.getRepository(AutomationRepairJobEvent).insert({ jobId: job.id, phase: 'finished', message: diagnosis });
        return null;
      }
      if (job.status === 'running') job.recoveryCount = (job.recoveryCount ?? 0) + 1;
      if (job.status === 'running' && job.attemptCount > 0) {
        await this.finalizeExpiredAttempt(manager, job.id, job.attemptCount, now, 'Worker lease expired before this attempt completed');
      }
      if (job.protocolVersion !== 2) { job.triage = null; job.result = null; }
      if (job.protocolVersion === 2 && job.attemptCount === 0 && job.buildState?.stage === 'review'
        && job.buildState.caseLimit === undefined && !job.buildState.batches.some(batch=>batch.findings.length || batch.outcomes.length)) {
        job.buildState = newRepairBuild(job.failures.map(failure=>failure.itemId));
        if (dto.runtimeMetadata?.repairOptimizationVersion !== 1) delete job.buildState.optimizationVersion;
      }
      if (job.protocolVersion === 2 && job.buildState && !job.buildState.startedAt) job.buildState.startedAt = now.toISOString();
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
        protocolVersion: job.protocolVersion,
        buildState: job.buildState,
        checkpointPatch: job.protocolVersion === 2 ? job.patchDiff : undefined,
        failures: job.protocolVersion === 2 ? [] : job.failures,
        workflowFile: job.workflowFile,
        jobPlanYaml: job.jobPlanYaml,
        triageRequired: true,
        leaseDurationMs: LEASE_MS,
      };
    });
  }

  private async finalizeExpiredAttempt(manager: EntityManager, jobId: number, attemptNumber: number, now: Date, diagnosis: string) {
    const repository = manager.getRepository(AutomationRepairAttempt);
    const attempt = await repository.findOne({ where: { jobId, attemptNumber } });
    const executions = attempt?.runtimeMetadata?.executions;
    const runtimeMetadata = executions?.some(execution => execution.status === 'started')
      ? {
          ...attempt.runtimeMetadata,
          executions: executions.map(execution => execution.status === 'started'
            ? { ...execution, status: 'interrupted' as const, finishedAt: now.toISOString(), usage: null }
            : execution),
        }
      : undefined;
    await repository.update({ jobId, attemptNumber }, {
      status: 'failed', phase: 'finished', finishedAt: now, diagnosis,
      ...(runtimeMetadata ? { runtimeMetadata } : {}),
    });
  }

  async batchForWorker(jobId: number, dto: RepairBuildBatchDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    const batch = job.buildState?.batches[dto.batchIndex];
    if (job.protocolVersion !== 2 || !batch) throw new BadRequestException('Unknown build batch');
    return { ...job, failures: job.failures.filter((entry) => batch.itemIds.includes(entry.itemId)) };
  }

  async recordProviderExecution(jobId: number, dto: RecordAutomationRepairExecutionDto) {
    await this.requireLease(jobId,dto.leaseToken);
    if (Boolean(dto.execution) === Boolean(dto.selectFallbackFor)) throw new BadRequestException('Submit an execution or a fallback selection');
    return this.dataSource.transaction(async manager=>{
      const jobs=manager.getRepository(AutomationRepairJob);
      const job=await jobs.createQueryBuilder('job').setLock('pessimistic_write').where('job.id = :id',{id:jobId}).getOne();
      if (!job || job.status!=='running' || job.leaseToken!==dto.leaseToken || !job.leaseExpiresAt || job.leaseExpiresAt<=new Date() || job.archivedToJobId)
        throw new ConflictException('Provider execution lost its worker lease');
      const attempts=manager.getRepository(AutomationRepairAttempt);
      const attempt=await attempts.findOneBy({jobId,attemptNumber:job.attemptCount});
      if (!attempt || attempt.runtimeMetadata?.harness!=='opencode') throw new ConflictException('Attempt does not support provider execution records');
      const metadata=attempt.runtimeMetadata;
      const records=metadata.executions ?? [];
      const primaryProvider=metadata.primaryProvider ?? 'cursor';
      const secondaryProvider=metadata.secondaryModel ? primaryProvider === 'deepseek' ? 'opencode' : 'deepseek' : null;
      if (dto.execution) {
        const value={...dto.execution,usage:dto.execution.usage ?? null};
        const expected=value.provider===primaryProvider ? metadata.requestedModel : value.provider===secondaryProvider ? metadata.secondaryModel : value.provider==='deepseek' ? metadata.imagePrimaryModel : value.provider==='google' ? metadata.fallbackModel : null;
        if (!expected || value.requestedModel!==expected) throw new BadRequestException('Provider execution differs from the attempt configuration');
        const selected=job.buildState?.optimizationVersion === 1
          ? job.buildState.batches[value.batch]?.providerSelection?.[value.phase]
          : metadata.providerSelection?.[value.phase] ?? job.buildState?.providerSelection?.[value.phase];
        if (value.provider==='google' || value.provider===secondaryProvider) {
          if (selected!==value.provider) throw new ConflictException('Fallback provider was not selected');
        } else if (value.status==='started' && selected) throw new ConflictException('Provider selection has already advanced');
        if (value.phase==='repair' && !['investigating','proposing_patch'].includes(job.phase)) throw new ConflictException('Code repair is not authorized in this phase');
        metadata.executions=upsertProviderExecution(records,value,job.buildState?.batches.length ?? 1);
        await attempts.update({id:attempt.id},{runtimeMetadata:metadata});
      } else {
        const phase=dto.selectFallbackFor!;
        const target=dto.fallbackProvider ?? 'google';
        const independent = job.buildState?.optimizationVersion === 1;
        const batch = independent && dto.batchIndex !== undefined ? job.buildState!.batches[dto.batchIndex] : undefined;
        if (independent && !batch) throw new BadRequestException('Fallback requires a valid batch');
        if ((independent ? batch?.providerSelection?.[phase] : metadata.providerSelection?.[phase] ?? job.buildState?.providerSelection?.[phase])===target) return {ok:true};
        const prior=[...records].reverse().find(record=>record.phase===phase && (!independent || record.batch===dto.batchIndex));
        const next=prior?.provider===primaryProvider && secondaryProvider ? secondaryProvider
          : [primaryProvider,secondaryProvider,...(metadata.imagePrimaryModel ? ['deepseek'] : [])].includes(prior?.provider ?? '') && metadata.fallbackModel ? 'google' : null;
        if (target!==next || prior?.status!=='failed' || !['quota','rate_limit','transient'].includes(prior.failureKind ?? ''))
          throw new ConflictException('No provider failure authorizes fallback');
        if (job.buildState) {
          if (batch) batch.providerSelection={...batch.providerSelection,[phase]:target};
          else job.buildState.providerSelection={...job.buildState.providerSelection,[phase]:target};
          await jobs.update({id:job.id},{buildState:job.buildState});
        }
        if (!independent) metadata.providerSelection={...metadata.providerSelection,[phase]:target};
        await attempts.update({id:attempt.id},{runtimeMetadata:metadata});
        const message=`${prior.provider==='deepseek'?'DeepSeek':prior.provider==='cursor'?'Cursor':'OpenCode Free'} unavailable (${prior.failureKind}); continued with ${target} for ${phase}`;
        await manager.getRepository(AutomationRepairJobEvent).insert({jobId,phase:job.phase,message});
      }
      return {ok:true};
    });
  }

  async checkpointBuild(jobId: number, dto: RepairBuildCheckpointDto) {
    const current = await this.requireLease(jobId, dto.leaseToken);
    if (!current.sourceCommit) throw new BadRequestException('Pin the checked-out revision before submitting build findings');
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(AutomationRepairJob);
      const job = await repo.createQueryBuilder('job').setLock('pessimistic_write').where('job.id = :id', { id: jobId }).getOne();
      if (!job || job.status !== 'running' || job.leaseToken !== dto.leaseToken || !job.leaseExpiresAt || job.leaseExpiresAt <= new Date() || job.archivedToJobId) throw new ConflictException('Build checkpoint lost its worker lease');
      const attempt=await manager.getRepository(AutomationRepairAttempt).findOneBy({jobId,attemptNumber:current.attemptCount});
      if (job.buildState?.optimizationVersion === 1 && !job.buildState.batches[dto.batchIndex]?.evidenceSnapshot)
        throw new ConflictException('Collect durable batch evidence before checkpointing');
      if (attempt?.runtimeMetadata?.harness === 'opencode' && !dto.executionId)
        throw new ConflictException('OpenCode checkpoints must reference a provider execution');
      if (dto.executionId) {
        assertCheckpointExecution(attempt?.runtimeMetadata?.executions ?? [],dto.executionId,dto.stage,dto.batchIndex,
          Boolean(dto.outcomes?.some(outcome=>outcome.status==='prepared')));
      }
      const accepted = acceptBuildCheckpoint(job, dto);
      if(dto.executionId) accepted.state.batches[dto.batchIndex][dto.stage==='triage'?'triageExecutionId':'repairExecutionId']=dto.executionId;
      const result = { ...job.result, report: 'Build investigation in progress', changedPaths: extractChangedPaths(accepted.patchDiff ?? ''), validation: 'not_run' as const, usage: buildUsage(accepted.state) };
      const updated = await repo.update({ id: job.id, status: 'running', leaseToken: dto.leaseToken, leaseExpiresAt: MoreThan(new Date()) }, { buildState: accepted.state, patchDiff: accepted.patchDiff, result });
      if (!updated.affected) throw new ConflictException('Build checkpoint lost its worker lease before persistence');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: current.attemptCount }, { result: { ...result, usage: buildUsage(accepted.state, current.attemptCount) }, patchDiff: accepted.patchDiff });
      return { buildState: accepted.state };
    });
  }

  async finishBuild(jobId: number, leaseToken: string) {
    const job = await this.requireLease(jobId, leaseToken);
    const review = job.buildState?.stage === 'review';
    if (job.protocolVersion !== 2 || !job.buildState || !(review ? buildDiagnosisComplete(job.buildState) : buildWorkComplete(job.buildState))) throw new ConflictException('Every failure needs a recorded outcome before the build can finish');
    const progress = repairBuildProgress(job.buildState);
    const publishedCandidate = buildAllowsPublication(job.buildState) && Boolean(job.patchDiff);
    if (publishedCandidate && !job.sourceCommit) throw new BadRequestException('Pin the build source revision before publication');
    const requested = job.buildState.stage === 'repair' && Boolean(job.publicationRequestedAt);
    const blocked = requested && !publishedCandidate;
    const coverage = progress.excluded ? `${progress.excluded} failures were not investigated because the ${progress.caseLimit}-case limit was reached. ` : '';
    const diagnosis = review
      ? `${progress.reviewed} of ${progress.totalFailures ?? progress.total} failures reviewed. ${coverage}Ready for QA review; request a draft PR to prepare code changes. Validation has not been run.`
      : `${progress.reviewed} of ${progress.totalFailures ?? progress.total} failures reviewed; ${progress.prepared} automation changes prepared; ${progress.needsAction} need other action. ${coverage}${blocked ? 'No safe automation fix was prepared; no PR was created. ' : ''}Validation has not been run.`;
    const status = publishedCandidate ? 'patch_ready' as const : blocked ? 'needs_human' as const : 'triaged' as const;
    const now = new Date();
    const result = { report: diagnosis, validation: 'not_run' as const, changedPaths: extractChangedPaths(job.patchDiff ?? ''), usage: buildUsage(job.buildState), changeSummary: progress.prepared ? `${progress.prepared} automation cases addressed in one cumulative patch.` : undefined,
      investigationCoverage:{selected:progress.total,reviewed:progress.reviewed,excluded:progress.excluded??0,totalFailures:progress.totalFailures??progress.total,caseLimit:progress.caseLimit} };
    await this.dataSource.transaction(async (manager) => {
      const updated = await manager.getRepository(AutomationRepairJob).update({ id: jobId, status: 'running', leaseToken, leaseExpiresAt: MoreThan(now) }, { status, phase: 'finished', diagnosis, statusMessage: diagnosis, result, finishedAt: now,
        publicationStatus: requested && publishedCandidate ? 'pending' : blocked ? 'failed' : 'off',
        publicationRequestedAt: requested ? job.publicationRequestedAt : null,
        publicationError: blocked ? 'No safe automation fix was prepared. Review the updated case findings and blockers; no PR was created.' : null,
        leaseToken: null, leaseExpiresAt: null });
      if (!updated.affected) throw new ConflictException('Build completion lost its worker lease');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: job.attemptCount }, { status, phase: 'finished', diagnosis, result: { ...result, usage: buildUsage(job.buildState!, job.attemptCount) }, finishedAt: now, patchDiff: job.patchDiff });
      await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: 'finished', message: diagnosis });
    });
    return { ok: true };
  }

  async heartbeat(jobId: number, dto: HeartbeatAutomationRepairJobDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (job.workerId) await this.settings.recordWorker(job.workerId);
    const now = new Date();
    if (['investigating', 'proposing_patch'].includes(dto.phase) && !(job.protocolVersion === 2 ? job.buildState && job.buildState.stage !== 'review' && buildDiagnosisComplete(job.buildState) && job.buildState.batches.some((batch) => repairEligibleIds(batch).length) : permitsAutomationRepair(job.triage))) {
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
    if (job.protocolVersion === 2 && (dto.status !== 'failed' || dto.patchDiff)) throw new ConflictException('Build workers must use accepted checkpoints and build completion');
    if (job.protocolVersion !== 2 && !permitsAutomationRepair(job.triage) && (dto.status !== 'failed' || dto.patchDiff)) {
      throw new ConflictException('Triage has not authorized automation repair or a patch');
    }
    if (dto.status === 'patch_ready' && !dto.patchDiff?.trim()) {
      throw new BadRequestException('A patch-ready job must include a non-empty patch');
    }
    if (dto.status === 'patch_ready' && dto.proposedClassification !== 'automation_defect') throw new BadRequestException('The repair report must still identify an automation defect to accept a patch');
    if (dto.status === 'patch_ready' && !job.sourceCommit) throw new BadRequestException('Report the checked-out commit before submitting a patch');
    const now = new Date();
    job.status = dto.status;
    job.phase = 'finished';
    job.statusMessage = dto.status === 'patch_ready'
      ? 'Automation fix prepared; review the outcomes and create a draft PR when ready'
      : dto.status === 'needs_human'
        ? 'The repair agent could not prepare a patch that is ready for review'
        : 'The repair worker could not complete this job';
    job.diagnosis = redact(dto.diagnosis) ?? '';
    job.patchDiff = job.protocolVersion === 2 ? job.patchDiff : dto.patchDiff ?? null;
    const usage = { ...job.result?.usage, ...dto.usage };
    if (hasInvalidRepairUsage(usage)) throw new BadRequestException('Cached tokens cannot exceed input tokens');
    job.result = {
      ...(Object.keys(usage).length ? { usage } : {}),
      report: redact(dto.report ?? dto.diagnosis) ?? '',
      validation: 'not_run',
      ...(dto.status === 'patch_ready' && dto.changeSummary?.trim() ? { changeSummary: redactRepairText(dto.changeSummary.trim(), 240) } : {}),
      changedPaths: extractChangedPaths(job.patchDiff ?? ''),
      proposedClassification: dto.proposedClassification ?? 'unknown',
      ...(job.triage ? { triage: job.triage } : {}),
    };
    job.errorMessage = dto.status === 'failed' ? job.diagnosis : null;
    job.leaseToken = null;
    job.leaseExpiresAt = null;
    job.heartbeatAt = now;
    job.finishedAt = now;
    job.publicationStatus = 'off';
    job.publicationRequestedAt = null;
    job.publicationError = null;
    await this.dataSource.transaction(async (manager) => {
      const updated = await manager.getRepository(AutomationRepairJob).update({ id: job.id, status: 'running', leaseToken: dto.leaseToken, leaseExpiresAt: MoreThan(now) }, {
        status: job.status, phase: job.phase, statusMessage: job.statusMessage, diagnosis: job.diagnosis, patchDiff: job.patchDiff,
        result: job.result, errorMessage: job.errorMessage, leaseToken: null, leaseExpiresAt: null, heartbeatAt: now,
        finishedAt: now, publicationStatus: job.publicationStatus, publicationRequestedAt: null, publicationError: null,
      });
      if (!updated.affected) throw new ConflictException('Repair worker lease was lost before completion');
      await manager.getRepository(AutomationRepairAttempt).update({ jobId, attemptNumber: job.attemptCount }, { status: job.status, phase: 'finished', finishedAt: now,
        sourceCommit: job.sourceCommit, sessionId: redact(dto.sessionId), diagnosis: job.diagnosis, patchDiff: job.patchDiff, result: job.protocolVersion === 2 && job.buildState ? { ...job.result!, usage: buildUsage(job.buildState, job.attemptCount) } : job.result,
      });
      await manager.getRepository(AutomationRepairJobEvent).insert({ jobId, phase: 'finished', message: job.statusMessage });
    });
    return this.getForRun(job.testRunId, job.id);
  }

  async jobForWorkerEvidence(jobId: number, leaseToken: string) {
    return this.requireLease(jobId, leaseToken);
  }

  async submitTriage(jobId: number, dto: SubmitAutomationRepairTriageDto) {
    const job = await this.requireLease(jobId, dto.leaseToken);
    if (job.protocolVersion === 2) throw new ConflictException('Use per-case build triage checkpoints');
    if (job.triage) throw new ConflictException('Triage was already submitted for this attempt');
    let triage: AutomationRepairTriage;
    try { triage = applyRepairTriageGate(redactUnknown(dto.triage)); }
    catch { throw new BadRequestException('Invalid triage report'); }
    triage.sessionId = redact(dto.sessionId);
    const repair = permitsAutomationRepair(triage);
    const now = new Date();
    const message = repair ? 'Triage identified an automation defect; code repair is authorized'
      : triage.action === 'already_fixed' ? 'Already fixed in the selected baseline; no patch or PR is needed'
      : triage.action === 'retry' ? 'Retry recommended with reasoning; no scenario rerun was started'
      : triage.action === 'investigate' ? 'Investigation recommended; no automation edits were made'
      : 'More evidence is needed; no automation edits were made';
    if (dto.usage && hasInvalidRepairUsage(dto.usage)) throw new BadRequestException('Cached tokens cannot exceed input tokens');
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
    if (job.archivedToJobId) throw new ConflictException('Historical duplicate investigation is archived');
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

  private publicCases(job: AutomationRepairJob) {
    return (job.failures ?? []).map((failure) => {
      const excluded = job.buildState?.excludedItemIds?.includes(failure.itemId) === true;
      const artifacts = (Array.isArray(failure.attachments) ? failure.attachments : [])
        .filter((artifact): artifact is { id: number; name: string; mimeType: string; size?: number; stepIndex?: number | null; stepKey?: string | null } => Boolean(artifact && Number.isInteger(artifact.id) && typeof artifact.name === 'string' && typeof artifact.mimeType === 'string'))
        .map((artifact) => ({ ...artifact, originalName: artifact.name, testRunItemId: failure.itemId, size: artifact.size ?? 0 }));
      return {
      ...(job.buildState?.caseLimit !== undefined ? {investigationStatus:excluded ? 'excluded_by_limit' as const : 'selected' as const} : {}),
      itemId: failure.itemId, refId: redactRepairText(failure.refId, 100), title: redactRepairText(failure.title, 200),
      outlineIndex: failure.outlineIndex, background: failure.background ? redactRepairText(failure.background, 2000) : null,
      steps: redactUnknown(failure.steps), errorLog: failure.errorLog ? redactRepairText(failure.errorLog.replace(/&#(?:10|x0*a);/gi, '\n'), 2000) : null,
      finding: excluded ? undefined : [...(job.buildState?.batches ?? []), ...(job.buildState?.reviewedBatches ?? [])].flatMap((batch) => batch.findings).find((entry) => entry.itemId === failure.itemId)?.triage,
      preparation: job.buildState?.batches.flatMap((batch) => batch.outcomes).find((entry) => entry.itemId === failure.itemId),
      historicalFinding: job.protocolVersion !== 2,
      historicalInvestigationId: job.protocolVersion !== 2 ? failure.legacyJobId ?? job.id : undefined,
      artifacts: rankRepairEvidenceForCase(failure, artifacts).slice(0, 20).map((artifact) => ({ id: artifact.id, name: redactRepairText(artifact.name, 200), mimeType: artifact.mimeType, path: null as string | null })),
    };
    });
  }

  private toPublicJob(job: AutomationRepairJob) {
    const { leaseToken: _leaseToken, publicationLeaseToken: _publicationLeaseToken, patchDiff: _patchDiff, buildState: _buildState, failures: _failures, ...publicJob } = job;
    return { ...publicJob, repairRequested: job.buildState?.stage === 'repair', caseCount: job.failures?.length ?? 0, ...(job.buildState ? { progress: repairBuildProgress(job.buildState) } : {}), cases: this.publicCases({ ...job, failures: (job.failures ?? []).slice(0, 50) }) };
  }
}

function redact(value: string | null | undefined): string | null {
  if (!value) return null;
  return redactRepairText(value, MAX_FAILURE_TEXT);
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
    case 'triaging': return 'Classifying recorded failure evidence before any code edits';
    case 'investigating': return 'The repair agent is investigating the selected failure evidence';
    case 'proposing_patch': return 'The repair agent is preparing a code change for review';
    case 'queued': return 'Waiting for the repair worker';
    case 'finished': return 'Repair job finished';
  }
}
