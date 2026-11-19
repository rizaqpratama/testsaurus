import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  buildStepEvidenceKey,
  normalizeStepEvidenceName,
  type StepStatus,
  type TestRunIngestDiagnostics,
} from '@testsaurus/shared';
import { createHash } from 'crypto';
import {
  DataSource,
  In,
  IsNull,
  Not,
  Repository,
} from 'typeorm';
import { GithubWorkflowClient } from './github-workflow.client';
import { IdentityFacade } from '../../identity/public/identity.facade';
import { StorageService } from '../../platform/public/storage.service';
import { QA_REPORTS_STORAGE } from '../../platform/public/storage.tokens';
import { ExecutionCatalogFacade } from '../../test-management/public/execution-catalog.facade';
import { extractRawContent, parseStepsWithTables } from '../../test-management/public/gherkin';
import { TestRunReportLifecycle } from './test-run-report-lifecycle';
import { IngestTestRunResultsDto } from './ingest-test-run-results.dto';
import { notificationDurationMs } from './notification-duration';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { TestRunExecution } from './test-run-execution.entity';
import {
  collectDuplicateTcRefIds,
  collectRowTcRefIdCounts,
  matchIngestResult,
  tryNormalizeTcRefId,
} from './test-run-ingest-match';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestRunItem } from './test-run-item.entity';
import { buildTestRunItemBlueprint } from './test-run-item.factory';
import { TestRunNotificationService } from './test-run-notification.service';
import { normalizeSourceRefId, parseTcRefId } from './test-run-reference';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRun } from './test-run.entity';
import {
  NormalizedIngestResult,
  TestRunExecutionSummary,
  deriveOutlineParentStatus,
  GithubDispatchContext,
  PreparedAutomatedIngest,
  FinalizedAutomatedIngest,
  AllureAttachmentTask,
  ParsedReportsZip,
  ZipFileEntry,
  getSnapshotBackground,
} from './test-run-support';
import { TestRunReader } from './test-run-reader';
import { GithubBuilds } from './github-builds';
import { ManualExecutionState } from './manual-execution-state';
import { IngestResultParsers } from './ingest-result-parsers';
import { ExecutionPlanning } from './execution-planning';

@Injectable()
export class AutomatedIngest {
  private readonly logger = new Logger(AutomatedIngest.name);

  constructor(
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    @InjectRepository(TestRunIngest)
    private readonly ingestRepo: Repository<TestRunIngest>,
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRunAutomationConfig)
    private readonly automationConfigRepo: Repository<TestRunAutomationConfig>,
    @InjectRepository(TestRunConfiguredTestCase)
    private readonly configuredTestCaseRepo: Repository<TestRunConfiguredTestCase>,
    private readonly catalog: ExecutionCatalogFacade,
    private readonly storage: StorageService,
    private readonly githubService: GithubWorkflowClient,
    private readonly dataSource: DataSource,
    private readonly reader: TestRunReader,
    private readonly githubBuilds: GithubBuilds,
    private readonly manualState: ManualExecutionState,
    private readonly parsers: IngestResultParsers,
    private readonly planning: ExecutionPlanning,
    @Optional() private readonly usersService?: IdentityFacade,
    @Optional() @Inject(QA_REPORTS_STORAGE) private readonly qaReportsStorage?: StorageService,
    @Optional() private readonly testRunReports?: TestRunReportLifecycle,
    @Optional() private readonly testRunNotificationService?: TestRunNotificationService,
  ) {}

  private async prepareAutomatedIngest(
    params: {
      runId: number;
      results: NormalizedIngestResult[];
      allureOutlineResults?: NormalizedIngestResult[];
      unmatchedTitles?: string[];
      idempotencyKey?: string;
      githubRunId?: string;
      executionId?: number;
      githubRunAttempt?: number;
      sourceDigest?: string;
      rawArtifactKey?: string;
      workflowOutcome?: 'success' | 'failure';
    },
    idempotencyKeyHeader?: string,
  ): Promise<PreparedAutomatedIngest> {
    const idempotencyKey = params.idempotencyKey?.trim() || idempotencyKeyHeader?.trim();
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency key is required (x-idempotency-key header or payload idempotencyKey)');
    }

    const existingIngest = await this.ingestRepo.findOne({ where: { idempotencyKey } });
    if (existingIngest) {
      if (existingIngest.testRunId !== params.runId ||
          (params.executionId != null && existingIngest.testRunExecutionId !== undefined && existingIngest.testRunExecutionId !== params.executionId) ||
          (params.githubRunId && existingIngest.githubRunId !== undefined && existingIngest.githubRunId !== params.githubRunId) ||
          (params.githubRunAttempt != null && existingIngest.githubRunAttempt !== undefined && existingIngest.githubRunAttempt !== params.githubRunAttempt) ||
          (params.sourceDigest && existingIngest.sourceDigest !== undefined && existingIngest.sourceDigest !== params.sourceDigest)) {
        throw new ConflictException('Idempotency key belongs to a different GitHub ingest');
      }
      return { existingRun: await this.reader.findOne(existingIngest.testRunId), idempotencyKey };
    }

    const run = await this.reader.findOne(params.runId);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Ingest is only supported for automated runs');
    }

    const execution = await this.resolveIngestExecution(run, params);
    const provenanceMode = await this.assertGithubIngestProvenance(execution, {
      githubRunAttempt: params.githubRunAttempt,
      sourceDigest: params.sourceDigest,
      githubRunId: params.githubRunId,
    });
    if (provenanceMode === 'replay') {
      return { existingRun: await this.reader.findOne(run.id, execution.id), idempotencyKey };
    }
    if (execution.id !== run.currentExecutionId) {
      run.items = await this.reader.loadExecutionItems(execution.id);
      run.currentExecution = execution;
    }

    const allureEmbeddedMap = params.results.some((result) => result.allureSteps?.length)
      ? await this.loadAllureEmbeddedMap(run.projectId)
      : new Map<string, string[]>();

    const executableItems = run.items.filter((item) => item.tcRefId != null);
    const reportedRefs = new Set(params.results.map((result) => tryNormalizeTcRefId(result.tcRefId)).filter(Boolean));
    const resolvedOutlines = (params.allureOutlineResults ?? []).flatMap((result) => {
      const child = this.parsers.resolveOutlineChildFromSnapshot(result.tcRefId, result.outlineParameterValues, run.items);
      return child?.tcRefId && !reportedRefs.has(child.tcRefId)
        ? [{ ...result, tcRefId: child.tcRefId }] : [];
    });
    const results = [...params.results, ...resolvedOutlines];
    const duplicateTcRefIds = collectDuplicateTcRefIds(results);
    const rowTcRefIdCounts = collectRowTcRefIdCounts(results);
    const reportedResultTokens = new Set<string>();
    const reportedResultBaseRefs = new Set<string>();
    for (const result of results) {
      const normalized = tryNormalizeTcRefId(result.tcRefId);
      if (!normalized) continue;
      reportedResultTokens.add(normalized);
      try {
        reportedResultBaseRefs.add(parseTcRefId(normalized).refId);
      } catch {
        continue;
      }
    }
    const matched = new Set<number>();
    const unmatchedFromResults: string[] = [];
    const driftedRefs: string[] = [];
    const unattributedResults: TestRunIngestDiagnostics['unattributedResults'] = [];
    const matches = results.map((result) => ({
      result,
      match: matchIngestResult(result, executableItems, duplicateTcRefIds, rowTcRefIdCounts),
    }));
    const claims = new Map<number, typeof matches>();
    for (const entry of matches) {
      if (entry.match.item) {
        const id = entry.match.item.id;
        claims.set(id, [...(claims.get(id) ?? []), entry]);
      }
    }
    for (const { result, match } of matches) {
      const normalizedRef = tryNormalizeTcRefId(result.tcRefId);
      let item = match.item as TestRunItem | null;
      let reason: string = match.reason;
      if (item) {
        const competing = claims.get(item.id)!;
        // A verbatim plain result takes precedence over a drift row, regardless of
        // report order. Multiple equally strong claims remain unattributed.
        const exact = competing.filter((entry) =>
          tryNormalizeTcRefId(entry.result.tcRefId) === item.tcRefId);
        if (competing.length > 1 && !(exact.length === 1 && exact[0].result === result)) {
          reason = 'conflicting_results';
          item = null;
        }
      }
      if (!item) {
        if (result.title?.trim()) unmatchedFromResults.push(result.title.trim());
        unattributedResults.push({
          tcRefId: normalizedRef ?? result.tcRefId?.trim() ?? null,
          title: result.title?.trim() || null,
          status: result.status,
          reason,
        });
        if (reason !== 'unmatched') {
          driftedRefs.push(`${normalizedRef ?? result.tcRefId ?? result.title ?? 'Unknown result'}: ${reason}${reason === 'conflicting_results' ? ' (conflicts with another reported result)' : ''}; result could not be attributed to a selected Testsaurus item`);
        }
        this.logger.warn(
          `prepareAutomatedIngest run#${run.id} ${reason} for result tcRefId=${result.tcRefId ?? 'n/a'} tcId=${result.testCaseId ?? 'n/a'} title="${(result.title ?? '').trim()}"`,
        );
        continue;
      }

      if (match.reason === 'drift_index_fallback') {
        driftedRefs.push(
          `${normalizedRef} -> ${item.tcRefId}: outline-row result attributed to the plain scenario item (contract drift between Testsaurus and automation gherkin)`,
        );
      }
      this.logger.log(
        `prepareAutomatedIngest run#${run.id} MATCHED result tcRefId=${result.tcRefId ?? item.tcRefId} "${(result.title ?? '').trim()}" -> item#${item.id} (${item.tcRefId})`,
      );
      item.executionStatus = result.status;
      item.duration = result.durationMs ?? item.duration;
      const mappedSteps = result.allureSteps?.length
        ? this.parsers.mapAllureStepEvidence(item, result.allureSteps, allureEmbeddedMap)
        : null;
      if (mappedSteps) {
        item.stepStatuses = mappedSteps.statuses as StepStatus[];
      } else {
        item.stepStatuses = null;
      }
      const unmatchedDetails = mappedSteps?.unmatched.length
        ? mappedSteps.unmatched.map((step) => `${step.status.toUpperCase()}: ${step.name}${step.message ? `\n${step.message}` : ''}${step.trace ? `\n${step.trace}` : ''}`).join('\n\n')
        : undefined;
      item.errorLog = [result.errorLog, unmatchedDetails ? `Allure steps without a reliable step match:\n${unmatchedDetails}` : undefined]
        .filter((value): value is string => !!value?.trim()).join('\n\n') || null;
      item.errorStack = result.errorStack ?? (mappedSteps?.unmatched.some((step) => step.trace)
        ? mappedSteps.unmatched.map((step) => step.trace).filter(Boolean).join('\n\n')
        : null);
      matched.add(item.id);
    }

    const missingItems = executableItems.filter((item) => !matched.has(item.id));
    for (const item of missingItems) {
      if (item.executionStatus !== 'not_executed') continue;
      // Final workflow callbacks carry the selected population separately from
      // reported results. Absence is not an explicit pytest skip.
      if (params.workflowOutcome) continue;
      // A selected item only becomes a synthetic skip when the report contains no evidence
      // at all for its identity. When the report carries row-indexed results under the same
      // ref but none could be attributed (contract drift), the evidence clearly exists —
      // leave the status untouched and record the drift instead of laundering the row into
      // a skipped outcome.
      const itemRef = tryNormalizeTcRefId(item.tcRefId);
      let hasReportedEvidence = claims.has(item.id) || (itemRef != null && reportedResultTokens.has(itemRef));
      if (itemRef && !hasReportedEvidence) {
        try {
          const parsedItemRef = parseTcRefId(itemRef);
          if (parsedItemRef.outlineIdx == null) {
            // Plain scenario: any row-indexed result under the same ref is evidence of an
            // execution that could only have been the unexpanded item itself.
            hasReportedEvidence = reportedResultBaseRefs.has(parsedItemRef.refId);
          } else {
            // A plain result cannot identify which expanded row ran. Sibling row
            // evidence alone still leaves an unreported child as a genuine skip.
            hasReportedEvidence = reportedResultTokens.has(parsedItemRef.refId);
          }
        } catch {
          // Unparseable item refs keep the verbatim-token check only.
        }
      }
      if (hasReportedEvidence) continue;
      item.executionStatus = 'skipped';
    }
    await this.itemRepo.save(executableItems);

    const outlineParents = run.items.filter(
      (item) => item.parentOutlineId == null && item.tcRefId == null,
    );
    for (const parent of outlineParents) {
      const children = executableItems.filter((item) => item.parentOutlineId === parent.id);
      parent.executionStatus = deriveOutlineParentStatus(children);
    }
    if (outlineParents.length) await this.itemRepo.save(outlineParents);

    const allItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
    const summary = this.reader.computeExecutionSummary(allItems);
    const unmatchedTitles = Array.from(
      new Set([
        ...(params.unmatchedTitles ?? []),
        ...unmatchedFromResults,
      ].map((title) => title.trim()).filter((title) => title.length > 0)),
    );
    const driftedRefsSummary = Array.from(
      new Set(driftedRefs.map((ref) => ref.trim()).filter((ref) => ref.length > 0)),
    );

    const diagnostics = { driftedRefs: driftedRefsSummary, unattributedResults };
    execution.ingestDiagnostics = diagnostics;
    const githubRunAttempt = params.githubRunAttempt ?? (execution.lastAcceptedGithubRunAttempt == null ? 1 : undefined);
    return {
      run,
      execution,
      idempotencyKey,
      summary,
      unmatchedTitles,
      diagnostics,
      unresolvedDrift: unattributedResults.some((result) => result.reason !== 'unmatched'),
      driftedRefs: driftedRefsSummary.length ? driftedRefsSummary : undefined,
      driftedFailureCount: unattributedResults.filter((result) => result.status === 'failed' || result.status === 'error').length,
      allureEmbeddedMap,
      githubRunAttempt,
      sourceDigest: params.sourceDigest ?? null,
      githubRunId: params.githubRunId ?? execution.githubRunId,
      rawArtifactKey: params.rawArtifactKey ?? null,
      matchedItemIds: Array.from(matched),
    };
  }

  async finalizeGithubResults(
    dto: IngestTestRunResultsDto & { allureOutlineResults?: NormalizedIngestResult[] },
    idempotencyKeyHeader?: string,
  ): Promise<FinalizedAutomatedIngest> {
    if (!dto.results?.length && dto.workflowOutcome !== 'failure') {
      throw new BadRequestException('At least one GitHub ingest result is required');
    }
    const prepared = await this.prepareAutomatedIngest({
      runId: dto.runId,
      idempotencyKey: dto.idempotencyKey,
      results: dto.results,
      allureOutlineResults: dto.allureOutlineResults,
      unmatchedTitles: dto.unmatchedTitles,
      githubRunId: dto.githubRunId,
      executionId: dto.executionId,
      githubRunAttempt: dto.githubRunAttempt,
      sourceDigest: dto.sourceDigest,
      rawArtifactKey: (dto as { rawArtifactKey?: string }).rawArtifactKey ?? dto.qaReportsArtifact,
      workflowOutcome: dto.workflowOutcome,
    }, idempotencyKeyHeader);
    if (prepared.existingRun) {
      return { run: prepared.existingRun, prepared };
    }

    const run = prepared.run!;
    const execution = prepared.execution!;
    const summary = prepared.summary!;
    const failCount = (summary.byExecutionStatus.failed ?? 0)
      + (summary.byExecutionStatus.error ?? 0)
      // Drifted evidence (an execution clearly happened but no selected item could carry it)
      // must keep the execution and its GitHub check red while the summary stays honest.
      + (prepared.driftedFailureCount ?? 0);
    const now = new Date();
    const failed = failCount > 0 || prepared.unresolvedDrift || dto.workflowOutcome === 'failure' ||
      (dto.workflowOutcome === 'success' && (summary.byExecutionStatus.not_executed ?? 0) > 0);
    const keepCancelled = execution.status === 'cancelled';
    if (!keepCancelled) {
      execution.status = failed ? 'failed' : 'completed';
      execution.finishedAt = now;
    }
    if (dto.githubRunId) {
      execution.githubRunId = dto.githubRunId;
      execution.githubWorkflowUrl = dto.githubWorkflowUrl
        ?? this.githubBuilds.buildGithubWorkflowUrl(execution.githubRepoOwner, execution.githubRepoName, dto.githubRunId)
        ?? execution.githubWorkflowUrl;
    } else {
      execution.githubWorkflowUrl = dto.githubWorkflowUrl ?? execution.githubWorkflowUrl;
    }
    execution.branch = dto.branch ?? execution.branch;
    execution.commit = dto.commitSha ?? execution.commit;
    execution.startedAt = execution.startedAt ?? now;
    execution.callbackReceivedAt = now;
    await this.publishGithubCheck(
      run,
      execution,
      summary,
      keepCancelled ? 'cancelled' : (failed ? 'failure' : 'success'),
      prepared.githubRunAttempt,
    );
    await this.executionRepo.save(execution);
    await this.manualState.persistCurrentExecutionMirror(run, execution);
    return { run, prepared };
  }

  async completeGithubZipIngest(
    dto: IngestTestRunResultsDto,
    parsed: ParsedReportsZip,
    idempotencyKeyHeader?: string,
    zipBuffer?: Buffer,
  ): Promise<TestRun> {
    const allureOutlineResults = parsed.allureResults.filter((result) => {
      const ref = tryNormalizeTcRefId(result.tcRefId);
      return ref != null && parseTcRefId(ref).outlineIdx == null &&
        Object.keys(result.outlineParameterValues ?? {}).length > 0;
    });
    if (!parsed.junitResults.length && !allureOutlineResults.length && dto.workflowOutcome !== 'failure') {
      throw new BadRequestException('No test results found in the artifact zip');
    }

    const rawArtifactKey = dto.qaReportsArtifact ?? (dto.executionId && dto.githubRunAttempt && dto.sourceDigest
      ? this.parsers.buildRawIngestArtifactKey(dto.runId, dto.executionId, dto.githubRunAttempt, dto.sourceDigest)
      : undefined);
    const finalized = await this.finalizeGithubResults({
      ...dto,
      results: parsed.junitResults,
      allureOutlineResults,
      rawArtifactKey,
    }, idempotencyKeyHeader);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    const matchedItemIds = finalized.prepared.matchedItemIds ?? [];
    if (matchedItemIds.length) {
      await this.replaceIngestArtifactsForItems(matchedItemIds);
    }
    await this.attachAllureArtifactsToRun(
      finalized.run,
      parsed.allureTasks,
      parsed.zipByBasename,
      finalized.prepared.idempotencyKey!,
      collectDuplicateTcRefIds(parsed.junitResults),
      collectRowTcRefIdCounts(parsed.junitResults),
      finalized.prepared.allureEmbeddedMap,
      finalized.prepared.diagnostics,
    );
    const ingestId = await this.persistIngestRecord(finalized.prepared, finalized.run.id);
    if (ingestId && finalized.prepared.idempotencyKey) {
      await this.tagIngestArtifactsForKey(finalized.run.id, finalized.prepared.idempotencyKey, ingestId);
    }
    if (finalized.prepared.execution && dto.sourceDigest) {
      const storageKey =
        finalized.prepared.rawArtifactKey ??
        dto.qaReportsArtifact ??
        '';
      void this.testRunReports?.scheduleFromIngest({
        testRunExecutionId: finalized.prepared.execution.id,
        testRunIngestId: ingestId,
        sourceDigest: dto.sourceDigest,
        githubRunAttempt: finalized.prepared.githubRunAttempt ?? null,
        storageKey,
        zipBuffer: storageKey ? undefined : zipBuffer,
      });
    }
    await this.dispatchIngestNotification(finalized);
    return this.reader.findOne(finalized.run.id);
  }

  private async attachAllureArtifactsToRun(
    run: TestRun,
    tasks: AllureAttachmentTask[],
    zipByBasename: Map<string, ZipFileEntry>,
    idempotencyKey: string,
    duplicateTcRefIds: Set<string> = new Set(),
    rowTcRefIdCounts: Map<string, number> = new Map(),
    embeddedMap: Map<string, string[]> = new Map(),
    diagnostics?: TestRunIngestDiagnostics,
    testRunIngestId?: number | null,
  ): Promise<void> {
    const executableItems = run.items.filter((item) => item.tcRefId != null);
    this.logger.log(
      `attachAllureArtifactsToRun run#${run.id} ${tasks.length} allure task(s), ${executableItems.length} executable item(s)`,
    );

    for (const [taskIdx, task] of tasks.entries()) {
      const normalizedTaskRef = tryNormalizeTcRefId(task.resolvedTcRefId ?? task.tcRefId);
      if (normalizedTaskRef && diagnostics?.unattributedResults.some((result) =>
        tryNormalizeTcRefId(result.tcRefId) === normalizedTaskRef)) continue;
      const hasOutlineChildren = !!normalizedTaskRef && !/#\d+$/.test(normalizedTaskRef) && executableItems.some((candidate) => {
        const childRef = tryNormalizeTcRefId(candidate.tcRefId);
        return !!childRef && childRef.replace(/#\d+$/, '') === normalizedTaskRef && /#\d+$/.test(childRef);
      });
      const hasFrozenOutline = hasOutlineChildren && run.items.some((parent) => parent.tcRefId == null &&
        /^\s*Scenario Outline\s*:/im.test(extractRawContent(parent.snapshotSteps)) &&
        executableItems.some((child) => child.parentOutlineId === parent.id &&
          child.tcRefId && parseTcRefId(child.tcRefId).refId === normalizedTaskRef));
      const outlineItem = hasOutlineChildren
        ? (hasFrozenOutline
            ? this.parsers.resolveOutlineChildFromSnapshot(task.tcRefId, task.outlineParameterValues, run.items)
            : this.parsers.resolveOutlineChildByParameters(task.tcRefId, task.outlineParameters, executableItems))
        : null;
      const match = hasOutlineChildren
        ? { item: outlineItem, reason: outlineItem ? 'outline parameters' : 'outline parameters did not uniquely identify a child' }
        : matchIngestResult(
          { tcRefId: task.resolvedTcRefId ?? task.tcRefId, testCaseId: task.testCaseId, title: task.itemTitle },
          executableItems,
          duplicateTcRefIds,
          rowTcRefIdCounts,
        );
      const item = match.item as TestRunItem | null;
      if (!item) {
        this.logger.warn(
          `attachAllureArtifactsToRun run#${run.id} NO MATCH allure task[${taskIdx}] itemTitle="${task.itemTitle}"` +
          (task.stepPath?.length ? ` (step="${task.stepPath.join(' > ')}")` : ''),
        );
        continue;
      }
      this.logger.log(
        `attachAllureArtifactsToRun run#${run.id} MATCHED allure task[${taskIdx}] "${task.itemTitle}" -> item#${item.id} (${item.tcRefId})`,
      );

      let stepIndex: number | null = null;
      let stepKey: string | null = null;
      let stepIdentityCount: number | null = null;
      const attachedStepName = task.stepPath?.[task.stepPath.length - 1];
      if (attachedStepName) {
        const candidates = this.parsers.getSnapshotStepCandidates(item, embeddedMap).filter(
          (step) => normalizeStepEvidenceName(step.text) === normalizeStepEvidenceName(attachedStepName),
        );
        const occurrence = task.stepOccurrence ?? 0;
        if (task.stepOccurrenceCount === candidates.length && candidates[occurrence]) {
          stepIndex = candidates[occurrence].index;
          stepKey = buildStepEvidenceKey(attachedStepName, occurrence);
          stepIdentityCount = task.stepOccurrenceCount!;
        }
      }

      const zipEntry = zipByBasename.get(task.source);
      if (!zipEntry || zipEntry.dir) continue;
      const fileBuffer = await zipEntry.async('nodebuffer');

      const key = this.parsers.buildIngestArtifactStoredName(run.id, item.id, idempotencyKey, task.source);
      const existingArtifact = await this.artifactRepo.findOne({
        where: {
          testRunItemId: item.id,
          storedName: key,
        },
      });
      if (existingArtifact) continue;
      await this.storage.upload(fileBuffer, key, task.mimeType);
      const record = this.artifactRepo.create({
        testRunItemId: item.id, originalName: task.displayName, storedName: key,
        mimeType: task.mimeType, size: fileBuffer.length, stepIndex, stepKey, stepIdentityCount,
        testRunIngestId: testRunIngestId ?? null,
      });
      await this.artifactRepo.save(record);
    }
  }

  private async lookupAttemptStartedAt(
    run: TestRun,
    execution: TestRunExecution,
    attempt: number,
  ): Promise<Date | null> {
    if (!this.usersService || !execution.githubActorUserId || !execution.githubRunId) return null;
    const repo = await this.resolveAttemptRepo(run, execution);
    if (!repo) return null;

    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(execution.githubActorUserId);
    } catch {
      return null;
    }
    if (!githubToken) return null;

    try {
      const workflowAttempt = await this.githubService.getWorkflowRunAttempt(
        repo.owner,
        repo.name,
        githubToken,
        execution.githubRunId,
        attempt,
      );
      return workflowAttempt.runStartedAt;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'GitHub attempt lookup failed';
      this.logger.warn(
        `GitHub attempt start lookup failed for execution #${execution.id} attempt ${attempt}: ${message}`,
      );
      return null;
    }
  }

  private async loadAllureEmbeddedMap(projectId: number): Promise<Map<string, string[]>> {
    // A trashed embedded scenario must still expand for results already in flight.
    const embeddedCases = await this.catalog.embeddedDefinitions(projectId, { includeTrashed: true });
    const allureEmbeddedMap = new Map<string, string[]>();
    const embeddedByTitle = new Map<string, Array<{ title: string; content: string }>>();
    for (const testCase of Array.isArray(embeddedCases) ? embeddedCases : []) {
      if (!testCase || typeof testCase.title !== 'string') continue;
      const key = testCase.title.toLocaleLowerCase();
      embeddedByTitle.set(key, [...(embeddedByTitle.get(key) ?? []), testCase]);
    }
    for (const [title, matches] of embeddedByTitle) {
      if (matches.length !== 1) continue;
      allureEmbeddedMap.set(title, parseStepsWithTables(matches[0].content ?? '').map((step) => step.text));
    }

    return allureEmbeddedMap;
  }

  async persistIngestRecord(prepared: PreparedAutomatedIngest, testRunId: number): Promise<number | null> {
    if (!prepared.idempotencyKey || prepared.existingRun || !prepared.execution) {
      return prepared.ingestId ?? null;
    }
    const saved = await this.ingestRepo.save(this.ingestRepo.create({
      idempotencyKey: prepared.idempotencyKey,
      testRunId,
      testRunExecutionId: prepared.execution.id,
      githubRunAttempt: prepared.githubRunAttempt ?? null,
      sourceDigest: prepared.sourceDigest ?? null,
      githubRunId: prepared.githubRunId ?? null,
      rawArtifactKey: prepared.rawArtifactKey ?? null,
      unmatchedTitles: prepared.unmatchedTitles?.length ? prepared.unmatchedTitles : null,
      driftedRefs: prepared.driftedRefs?.length ? prepared.driftedRefs : null,
      diagnostics: prepared.diagnostics ?? null,
    }));
    if (prepared.githubRunAttempt != null) {
      prepared.execution.lastAcceptedGithubRunAttempt = prepared.githubRunAttempt;
      prepared.execution.acceptedIngestId = saved.id;
      await this.executionRepo.save(prepared.execution);
    }
    prepared.ingestId = saved.id;
    return saved.id;
  }

  private async publishGithubCheck(
    run: TestRun,
    execution: TestRunExecution,
    summary: TestRunExecutionSummary,
    conclusion: 'success' | 'failure' | 'cancelled',
    githubRunAttempt?: number | null,
  ): Promise<void> {
    if (!execution?.commit) {
      return;
    }
    const project = await this.catalog.projectDispatchConfiguration(run.projectId);
    const repoOwner = execution.githubRepoOwner?.trim() || project?.githubRepoOwner?.trim();
    if (!repoOwner) {
      return;
    }
    const fallbackWorkflowId = execution.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
    const workflow = fallbackWorkflowId
      ? await this.catalog.workflow(fallbackWorkflowId)
      : null;
    const repoName = execution.githubRepoName?.trim() || workflow?.githubRepoName?.trim();
    if (!repoName) {
      return;
    }

    if (!execution.githubActorUserId) {
      return;
    }
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(execution.githubActorUserId);
    } catch {
      return;
    }
    if (!githubToken) {
      return;
    }

    const diagnostics = execution.ingestDiagnostics;
    const unattributed = diagnostics?.unattributedResults ?? [];
    const driftLines = diagnostics?.driftedRefs ?? [];
    const byStatus = (status: string) => unattributed.filter((result) => result.status === status).length;
    const diagnosticSummary = [
      ...(unattributed.length ? [`Unattributed report outcomes: ${unattributed.length}. Passed: ${byStatus('passed')}, Failed: ${byStatus('failed')}, Errors: ${byStatus('error')}, Skipped: ${byStatus('skipped')}, Other: ${byStatus('other')}.`] : []),
      ...(driftLines.length ? ['Contract drift:', ...driftLines.slice(0, 50).map((line) => `- ${line.slice(0, 1000)}`)] : []),
      ...(driftLines.length > 50 ? [`${driftLines.length - 50} more reference warning(s). See Testsaurus for full details.`] : []),
      ...(!driftLines.length && unattributed.length ? unattributed.slice(0, 50).map((result) => `- ${(result.tcRefId ?? result.title ?? 'Unknown result').slice(0, 1000)}: ${result.reason}`) : []),
    ].join('\n');
    const check = await this.githubBuilds.createOrUpdateGithubCheck(
      {
        owner: repoOwner,
        repo: repoName,
        token: githubToken,
        headSha: execution.commit,
      },
      {
        status: 'completed',
        conclusion,
        completedAt: new Date().toISOString(),
        detailsUrl: execution.githubWorkflowUrl ?? undefined,
        outputTitle: `Testsaurus Run #${run.id}`,
        outputSummary: [`Selected: ${summary.total}. Executed: ${summary.executed}/${summary.total}. Passed: ${summary.byExecutionStatus.passed ?? 0}, Failed: ${summary.byExecutionStatus.failed ?? 0}, Errors: ${summary.byExecutionStatus.error ?? 0}, Skipped: ${summary.byExecutionStatus.skipped ?? 0}, Not executed: ${summary.byExecutionStatus.not_executed ?? 0}. Execution: ${conclusion}.`, diagnosticSummary, githubRunAttempt && githubRunAttempt > 1 ? `GitHub attempt ${githubRunAttempt}. Totals above are cumulative for Build #${execution.executionIndex}.` : ''].filter(Boolean).join("\n\n"),
      },
      execution.githubCheckRunId ?? undefined,
    );
    if (check?.id) {
      execution.githubCheckRunId = String(check.id);
    }
  }

  async dispatchIngestNotification(finalized: FinalizedAutomatedIngest): Promise<void> {
    const { run, prepared } = finalized;
    if (!this.testRunNotificationService) return;
    if (prepared.existingRun || !prepared.execution || !prepared.summary) {
      return;
    }

    const durationMs = await this.resolveIngestNotificationDuration(
      run,
      prepared.execution,
      prepared.githubRunAttempt,
    );
    await this.testRunNotificationService.notifyAfterIngest(
      run.id,
      prepared.execution.id,
      prepared.summary,
      prepared.unmatchedTitles?.length ?? 0,
      durationMs,
      prepared.diagnostics,
    );
  }

  private async assertGithubIngestProvenance(
    execution: TestRunExecution,
    provenance: { githubRunAttempt?: number; sourceDigest?: string; githubRunId?: string },
  ): Promise<'apply' | 'replay'> {
    const attempt = provenance.githubRunAttempt ?? 1;
    const requiresDigest = provenance.githubRunAttempt != null || execution.lastAcceptedGithubRunAttempt != null;
    if (requiresDigest && !provenance.sourceDigest) {
      throw new BadRequestException('sourceDigest is required for cumulative GitHub ingest');
    }
    if (provenance.githubRunId && execution.githubRunId && execution.githubRunId !== provenance.githubRunId) {
      throw new ConflictException('GitHub run does not own this execution');
    }

    const existing = await this.ingestRepo.findOne({
      where: { testRunExecutionId: execution.id, githubRunAttempt: attempt },
    });
    if (existing) {
      if (provenance.sourceDigest && existing.sourceDigest === provenance.sourceDigest) {
        return 'replay';
      }
      if (existing.sourceDigest) {
        throw new ConflictException('GitHub run attempt already accepted with a different report digest');
      }
    }

    const lastAccepted = execution.lastAcceptedGithubRunAttempt;
    if (lastAccepted != null && attempt < lastAccepted) {
      throw new ConflictException('Stale GitHub run attempt callback');
    }
    return 'apply';
  }

  private async resolveAttemptRepo(
    run: TestRun,
    execution: TestRunExecution,
  ): Promise<{ owner: string; name: string } | null> {
    let repoOwner = execution.githubRepoOwner?.trim() || '';
    let repoName = execution.githubRepoName?.trim() || '';
    if (!repoOwner) {
      const project = await this.catalog.projectDispatchConfiguration(run.projectId);
      repoOwner = project?.githubRepoOwner?.trim() || '';
    }
    if (!repoName) {
      const fallbackWorkflowId = execution.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
      const workflow = fallbackWorkflowId
        ? await this.catalog.workflow(fallbackWorkflowId)
        : null;
      repoName = workflow?.githubRepoName?.trim() || '';
    }
    if (!repoOwner || !repoName) return null;
    return { owner: repoOwner, name: repoName };
  }

  /** Routes GitHub ingest to an explicit execution; never maps unknown runs onto the current build. */
  private async resolveIngestExecution(
    run: TestRun,
    hints: { githubRunId?: string; executionId?: number },
  ): Promise<TestRunExecution> {
    if (hints.executionId != null) {
      const execution = await this.executionRepo.findOne({
        where: { id: hints.executionId, testRunId: run.id },
      });
      if (!execution) {
        throw new BadRequestException(`Execution #${hints.executionId} not found for test run #${run.id}`);
      }
      if (hints.githubRunId && execution.githubRunId && execution.githubRunId !== hints.githubRunId) {
        throw new BadRequestException('GitHub run id does not match the routed execution');
      }
      return execution;
    }
    if (hints.githubRunId) {
      const execution = await this.executionRepo.findOne({
        where: { testRunId: run.id, githubRunId: hints.githubRunId },
      });
      if (!execution) {
        throw new BadRequestException(`No execution is linked to GitHub run ${hints.githubRunId} for test run #${run.id}`);
      }
      return execution;
    }
    throw new BadRequestException('GitHub ingest requires an execution id or a GitHub run id');
  }

  private async resolveIngestNotificationDuration(
    run: TestRun,
    execution: TestRunExecution,
    githubRunAttempt?: number | null,
  ): Promise<number | null> {
    const attempt = githubRunAttempt ?? 1;
    const attemptStartedAt = attempt > 1
      ? await this.lookupAttemptStartedAt(run, execution, attempt)
      : null;
    return notificationDurationMs({
      startedAt: execution.startedAt,
      finishedAt: execution.finishedAt,
      githubRunAttempt: attempt,
      attemptStartedAt,
    });
  }

  /** Drop prior pipeline-uploaded artifacts for items being re-ingested; manual uploads stay. */
  private async replaceIngestArtifactsForItems(itemIds: number[]): Promise<void> {
    if (!itemIds.length) return;
    const artifacts = await this.artifactRepo.find({
      where: {
        testRunItemId: In(itemIds),
        testRunIngestId: Not(IsNull()),
      },
    });
    for (const artifact of artifacts) {
      await this.storage.delete(artifact.storedName);
      await this.artifactRepo.remove(artifact);
    }
  }

  private async tagIngestArtifactsForKey(
    testRunId: number,
    idempotencyKey: string,
    ingestId: number,
  ): Promise<void> {
    const prefix = this.parsers.buildIngestArtifactStoredNamePrefix(testRunId, idempotencyKey);
    await this.artifactRepo
      .createQueryBuilder()
      .update(TestRunArtifact)
      .set({ testRunIngestId: ingestId })
      .where('storedName LIKE :prefix', { prefix: `${prefix}%` })
      .andWhere('testRunIngestId IS NULL')
      .execute();
  }

  /**
   * Materialize the saved next-execution configuration into an untriggered
   * execution immediately before dispatch. Saving settings must not rewrite the
   * currently displayed execution, even when that execution is still pristine.
   */
  async synchronizePristineAutomatedExecution(
    runId: number,
    captured?: GithubDispatchContext,
    outlineSelections?: Map<number, Set<number>>,
  ): Promise<void> {
    const run = await this.reader.findOne(runId);
    const execution = run.currentExecution;
    if (run.executionMode !== 'automated' || !execution || !this.planning.isUntriggeredExecution(execution)) return;

    const config = captured ? null : await this.automationConfigRepo.findOne({ where: { testRunId: runId } });
    if (!captured && !config) return;
    const workflowId = captured?.workflowId ?? config?.testSuiteWorkflowId ?? null;
    const workflow = workflowId
      ? await this.catalog.workflow(workflowId)
      : null;
    const project = captured ? null : await this.catalog.projectDispatchConfiguration(run.projectId);
    const configuredIds = captured?.testCaseIds ?? (
      await this.configuredTestCaseRepo.find({ where: { testRunId: runId } })
    ).map((item) => item.testCaseId);
    outlineSelections ??= new Map(
      (captured?.outlineSelections ?? config?.outlineSelections ?? [])
        .map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
    );
    const testCases = await this.catalog.snapshots(configuredIds);
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const configuredSet = new Set(configuredIds);
    const removedItems = run.items.filter((item) => !configuredSet.has(item.testCaseId));
    const obsoleteArtifactKeys: string[] = [];

    await this.dataSource.transaction(async (em) => {
      for (const item of removedItems.sort((a, b) => Number(b.parentOutlineId != null) - Number(a.parentOutlineId != null))) {
        obsoleteArtifactKeys.push(...(item.artifacts ?? []).map((artifact) => artifact.storedName));
        await em.delete(TestRunItem, { id: item.id });
      }
      const removedSnapshotIds = new Set(removedItems.map((item) => item.testRunSnapshotId).filter((id): id is number => id != null));
      for (const snapshotId of removedSnapshotIds) await em.delete(TestRunSnapshot, { id: snapshotId });

      for (const testCaseId of configuredIds) {
        const testCase = testCaseById.get(testCaseId);
        if (!testCase) continue;
        const existingItems = run.items.filter((item) => item.testCaseId === testCaseId);
        const preserveOutlineMembership = existingItems.length > 0;
        const snapshotPayload = {
          snapshotRefId: normalizeSourceRefId(testCase.refId),
          snapshotTitle: testCase.title,
          snapshotSteps: { rawContent: testCase.content ?? '' },
          snapshotBackground: getSnapshotBackground(testCase),
          snapshotTags: (testCase.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
          snapshotFolderId: testCase.folderId ?? null,
        };
        const existingSnapshotId = existingItems.find((item) => item.testRunSnapshotId)?.testRunSnapshotId ?? null;
        let snapshot: TestRunSnapshot;
        if (existingSnapshotId) {
          await em.update(TestRunSnapshot, { id: existingSnapshotId }, snapshotPayload);
          snapshot = (await em.findOneBy(TestRunSnapshot, { id: existingSnapshotId }))!;
        } else {
          snapshot = await em.save(em.create(TestRunSnapshot, {
            testRunId: run.id,
            testRunExecutionId: execution.id,
            testCaseId,
            ...snapshotPayload,
          }));
        }

        const blueprint = buildTestRunItemBlueprint(run.id, execution.id, testCase, snapshot);
        const outlineParent = blueprint.children.length > 0 || blueprint.parent.tcRefId == null;
        let parent = outlineParent
          ? existingItems.find((item) => item.parentOutlineId == null && item.tcRefId == null)
          : existingItems.find((item) => item.tcRefId === blueprint.parent.tcRefId);
        const structuralFields = (source: any) => ({
          testRunSnapshotId: snapshot.id,
          snapshotTitle: source.snapshotTitle,
          snapshotSteps: source.snapshotSteps,
          snapshotStepsList: source.snapshotStepsList,
          snapshotTags: source.snapshotTags,
          snapshotFolderId: source.snapshotFolderId,
          snapshotBackground: source.snapshotBackground ?? null,
          outlineIdx: source.outlineIdx ?? null,
          tcRefId: source.tcRefId ?? null,
        });
        if (parent) {
          Object.assign(parent, structuralFields(blueprint.parent), { parentOutlineId: null });
          parent = await em.save(parent);
        } else {
          parent = await em.save(em.create(TestRunItem, blueprint.parent));
        }

        const retainedIds = new Set<number>([parent.id]);
        for (const childBlueprint of blueprint.children) {
          const selectedRows = outlineSelections?.get(testCaseId);
          if (selectedRows && !selectedRows.has(childBlueprint.outlineIdx as number)) continue;
          let child = existingItems.find((item) => item.tcRefId === childBlueprint.tcRefId);
          if (!child && preserveOutlineMembership && !outlineSelections?.has(testCaseId)) continue;
          if (child) {
            Object.assign(child, structuralFields(childBlueprint), { parentOutlineId: parent.id });
            child = await em.save(child);
          } else {
            child = await em.save(em.create(TestRunItem, { ...childBlueprint, parentOutlineId: parent.id }));
          }
          retainedIds.add(child.id);
        }
        const obsolete = existingItems
          .filter((item) => !retainedIds.has(item.id))
          .sort((a, b) => Number(b.parentOutlineId != null) - Number(a.parentOutlineId != null));
        for (const item of obsolete) {
          obsoleteArtifactKeys.push(...(item.artifacts ?? []).map((artifact) => artifact.storedName));
          await em.delete(TestRunItem, { id: item.id });
        }
      }

      await em.update(TestRunExecution, { id: execution.id }, {
        branch: captured?.branch ?? config!.branch,
        commit: captured ? captured.commit : config!.commit,
        configurationVersion: captured?.configurationVersion ?? config!.version,
        testSuiteWorkflowId: workflowId,
        workflowName: captured?.workflowName ?? workflow?.name ?? null,
        githubRepoOwner: captured?.repoOwner ?? (project?.githubRepoOwner?.trim() || null),
        githubRepoName: captured?.repoName ?? (workflow?.githubRepoName?.trim() || null),
        githubWorkflowFile: captured?.workflowPath ?? (workflow ? this.githubBuilds.normalizeWorkflowPath(workflow.workflowFile) : null),
      });
      await em.update(TestRun, run.id, {
        branch: captured?.branch ?? config!.branch,
        commit: captured ? captured.commit : config!.commit,
        testSuiteWorkflowId: workflowId,
      });
    });
    for (const storedName of obsoleteArtifactKeys) await this.storage.delete(storedName);
  }

  async ingestQaArtifact(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    if (!this.qaReportsStorage) {
      throw new BadRequestException('QA reports storage is not configured');
    }
    if (!dto.qaReportsArtifact) {
      throw new BadRequestException('qaReportsArtifact path is required');
    }

    const { buffer } = await this.qaReportsStorage.getObjectBuffer(dto.qaReportsArtifact);
    const digest = dto.sourceDigest ?? createHash('sha256').update(buffer).digest('hex');
    if (dto.sourceDigest && dto.sourceDigest !== digest) throw new BadRequestException('Report digest mismatch');
    dto = { ...dto, sourceDigest: digest };
    return this.completeGithubZipIngest(dto, await this.parsers.parseReportsZip(buffer), idempotencyKeyHeader, buffer);
  }
}
