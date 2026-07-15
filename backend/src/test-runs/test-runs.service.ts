import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
  Optional,
  Inject,
  Logger,
} from '@nestjs/common';
import * as JSZip from 'jszip';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, Between, ILike, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { Project } from '../projects/project.entity';
import { TestSuiteBambooPlan } from '../test-suites/test-suite-bamboo-plan.entity';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { StorageService } from '../storage/storage.service';
import { QA_REPORTS_STORAGE } from '../storage/storage.tokens';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { JiraCommentAttachment, JiraService } from '../jira/jira.service';
import { UsersService } from '../users/users.service';
import { GithubService } from '../github/github.service';
import { PostJiraCommentDto } from './dto/post-jira-comment.dto';
import { v4 as uuidv4 } from 'uuid';
import { IngestTestResultDto, IngestTestRunResultsDto } from './dto/ingest-test-run-results.dto';
import { IngestBambooResultsDto } from './dto/ingest-bamboo-results.dto';
import { QueryTestRunDto } from './dto/query-test-run.dto';
import { TestRunBambooBuild } from './test-run-bamboo-build.entity';
import { parseStepsWithTables, extractRawContent, countExpandedScenarios } from '../common/gherkin.utils';
import { XMLParser } from 'fast-xml-parser';
import { ExecutionStatus } from '@testsaurus/shared';

type NormalizedIngestResult = {
  testCaseId?: number;
  title?: string;
  status: 'passed' | 'failed' | 'skipped' | 'error' | 'other';
  durationMs?: number;
  errorLog?: string;
  errorStack?: string;
};

type TestRunExecutionSummary = {
  total: number;
  executed: number;
  byExecutionStatus: Record<string, number>;
};

type TestRunItemUpdateResult = {
  item: TestRunItem;
  run: {
    id: number;
    status: TestRun['status'];
    startedAt: Date | null;
    finishedAt: Date | null;
    summary: TestRunExecutionSummary;
  };
};

type BambooQueueResult = {
  buildNumber: string | null;
  buildResultKey: string | null;
  buildUrl: string | null;
  queuedAt: Date;
};

type PreparedAutomatedIngest = {
  existingRun?: TestRun;
  run?: TestRun;
  idempotencyKey?: string;
  summary?: TestRunExecutionSummary;
  unmatchedTitles?: string[];
};

type FinalizedAutomatedIngest = {
  run: TestRun;
  prepared: PreparedAutomatedIngest;
};

type AllureAttachmentTask = {
  itemTitle: string;
  stepName?: string;
  source: string;
  displayName: string;
  mimeType: string;
};

type ArtifactCapableIngestDto = {
  runId: number;
  idempotencyKey?: string;
  results?: IngestTestResultDto[];
  unmatchedTitles?: string[];
  qaReportsArtifact?: string;
};

type ZipFileEntry = {
  dir: boolean;
  async(type: 'nodebuffer'): Promise<Buffer>;
};

const RUN_STATUS_TRANSITIONS: Partial<Record<TestRun['status'], TestRun['status'][]>> = {
  created: ['pending', 'running', 'failed', 'timed_out', 'completed'],
  pending: ['running', 'ingesting', 'timed_out', 'failed', 'completed'],
  running: ['ingesting', 'completed', 'partial', 'failed', 'timed_out'],
  ingesting: ['completed', 'partial', 'failed'],
  partial: ['completed', 'failed'],
  timed_out: ['running', 'ingesting', 'completed', 'failed'],
  failed: ['pending', 'running', 'ingesting', 'completed'],
  not_started: ['in_progress', 'completed', 'created', 'pending', 'running'],
  in_progress: ['completed', 'ingesting', 'partial', 'failed', 'timed_out'],
  completed: [],
};

function snapshotTestRun(run: TestRun): Record<string, any> {
  return {
    name: run.name,
    description: run.description ?? null,
    status: run.status,
    projectId: run.projectId,
    testSuiteId: run.testSuiteId ?? null,
    testSuiteWorkflowId: run.testSuiteWorkflowId ?? null,
    testSuiteBambooPlanId: run.testSuiteBambooPlanId ?? null,
    executionMode: run.executionMode,
    scope: run.scope,
    scopeFilter: run.scopeFilter ?? null,
    branch: run.branch ?? null,
    commit: run.commit ?? null,
    githubRunId: run.githubRunId ?? null,
    githubWorkflowUrl: run.githubWorkflowUrl ?? null,
    githubCheckRunId: run.githubCheckRunId ?? null,
    callbackReceivedAt: run.callbackReceivedAt ?? null,
    startedAt: run.startedAt ?? null,
    finishedAt: run.finishedAt ?? null,
  };
}

function snapshotTestRunItem(item: TestRunItem): Record<string, any> {
  return {
    executionStatus: item.executionStatus,
    assignedTo: item.assignedTo ?? null,
    notes: item.notes ?? null,
    stepStatuses: item.stepStatuses ?? null,
    outlineExecutionStatuses: item.outlineExecutionStatuses ?? null,
    snapshotStepsList: item.snapshotStepsList ?? null,
  };
}

function isStepStatusRecord(value: unknown): value is { index: number; status: string; outlineRow?: number } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { index?: unknown; status?: unknown; outlineRow?: unknown };
  if (typeof candidate.index !== 'number' || !Number.isFinite(candidate.index)) return false;
  if (typeof candidate.status !== 'string') return false;
  if (candidate.outlineRow !== undefined && (typeof candidate.outlineRow !== 'number' || !Number.isFinite(candidate.outlineRow))) {
    return false;
  }
  return true;
}

function isOutlineRowExecutionStatusRecord(
  value: unknown,
): value is { row: number; status: ExecutionStatus; name?: string } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { row?: unknown; status?: unknown; name?: unknown };
  if (typeof candidate.row !== 'number' || !Number.isFinite(candidate.row) || candidate.row < 0) return false;
  if (typeof candidate.status !== 'string') return false;
  if (candidate.name !== undefined && typeof candidate.name !== 'string') return false;
  return true;
}

const EXECUTION_STATUS_VALUES = new Set<ExecutionStatus>([
  'not_executed',
  'in_progress',
  'completed',
  'passed',
  'failed',
  'skipped',
  'error',
  'other',
]);

/**
 * Derives the status for a single Examples row from the item's data.
 *  - First, consult `outlineExecutionStatuses` (set by the per-row dropdown).
 *  - Fall back to deriving from `stepStatuses` for that row (set by the
 *    per-step buttons) so the per-step flow also feeds the aggregate.
 *  - Default to `not_executed` when neither is present.
 */
function deriveRowStatusFromItem(item: TestRunItem, rowIdx: number): ExecutionStatus {
  const rowEntry = item.outlineExecutionStatuses?.find((e) => e.row === rowIdx);
  if (rowEntry) return rowEntry.status;

  if (item.stepStatuses) {
    let parsed: Array<{ index: number; status: string; outlineRow?: number }> = [];
    try {
      parsed = JSON.parse(item.stepStatuses) as typeof parsed;
    } catch {
      parsed = [];
    }
    const rowStepEntries = parsed.filter((s) => s.outlineRow === rowIdx);
    if (rowStepEntries.length > 0) {
      const hasFailed = rowStepEntries.some((s) => s.status === 'failed');
      if (hasFailed) return 'failed';
      const allPassed = rowStepEntries.every((s) => s.status === 'passed');
      if (allPassed) return 'passed';
      const allSkipped = rowStepEntries.every((s) => s.status === 'skipped');
      if (allSkipped) return 'skipped';
      const allPassedOrSkipped = rowStepEntries.every(
        (s) => s.status === 'passed' || s.status === 'skipped',
      );
      if (allPassedOrSkipped) return 'passed';
      const hasAnyTouched = rowStepEntries.some((s) => s.status !== 'not_executed');
      if (hasAnyTouched) return 'in_progress';
    }
  }
  return item.executionStatus;
}

/**
 * Auto-computes the aggregate parent status of a Scenario Outline from its
 * per-row (sub-scenario) statuses:
 *  - all sub-scenarios are `not_executed`     → no change (returns null)
 *  - some are `not_executed`, some are not    → `in_progress`
 *  - all sub-scenarios executed, same status   → that status
 *  - all sub-scenarios executed, mixed status → `completed`
 */
function computeAggregateOutlineStatus(
  item: TestRunItem,
  rowCount: number,
): ExecutionStatus | null {
  if (rowCount <= 1) return null;
  const rowStatuses: ExecutionStatus[] = [];
  for (let i = 0; i < rowCount; i++) {
    rowStatuses.push(deriveRowStatusFromItem(item, i));
  }
  const nonNotExecuted = rowStatuses.filter((s) => s !== 'not_executed');
  if (nonNotExecuted.length === 0) return null;
  if (nonNotExecuted.length < rowStatuses.length) return 'in_progress';
  const distinct = new Set(nonNotExecuted);
  if (distinct.size === 1) return nonNotExecuted[0];
  return 'completed';
}

/**
 * Validates and normalizes a (possibly partial) outlineExecutionStatuses
 * payload. Callers are not required to submit every row — the caller merges
 * the returned entries with whatever is already persisted, so a request can
 * target a single row (e.g. `[{ row: 1, status: 'passed' }]`) without
 * clobbering the others.
 */
function normalizeOutlineExecutionStatuses(
  input: unknown,
): { row: number; status: ExecutionStatus; name?: string }[] | null {
  if (input == null) return null;
  if (!Array.isArray(input) || !input.every(isOutlineRowExecutionStatusRecord)) {
    throw new BadRequestException('outlineExecutionStatuses must be an array of { row, status, name? } records');
  }
  const seen = new Map<number, { row: number; status: ExecutionStatus; name?: string }>();
  for (const entry of input) {
    if (!EXECUTION_STATUS_VALUES.has(entry.status as ExecutionStatus)) {
      throw new BadRequestException(`outlineExecutionStatuses entry has invalid status: ${entry.status}`);
    }
    const normalized: { row: number; status: ExecutionStatus; name?: string } = {
      row: entry.row,
      status: entry.status as ExecutionStatus,
    };
    if (typeof entry.name === 'string') normalized.name = entry.name;
    seen.set(entry.row, normalized);
  }
  return Array.from(seen.values()).sort((a, b) => a.row - b.row);
}

/**
 * Merges a partial set of outline row statuses into the item's existing
 * per-row statuses, keeping rows the caller did not mention untouched.
 */
function mergeOutlineExecutionStatuses(
  existing: { row: number; status: ExecutionStatus; name?: string }[] | null | undefined,
  updates: { row: number; status: ExecutionStatus; name?: string }[],
): { row: number; status: ExecutionStatus; name?: string }[] {
  const merged = new Map<number, { row: number; status: ExecutionStatus; name?: string }>();
  for (const entry of existing ?? []) merged.set(entry.row, entry);
  for (const entry of updates) merged.set(entry.row, entry);
  return Array.from(merged.values()).sort((a, b) => a.row - b.row);
}

function outlineRowCountFromContent(content: string): number {
  return countExpandedScenarios(content);
}

@Injectable()
export class TestRunsService {
  private readonly logger = new Logger(TestRunsService.name);

  constructor(
    @InjectRepository(TestRun)
    private readonly runRepo: Repository<TestRun>,
    @InjectRepository(TestRunItem)
    private readonly itemRepo: Repository<TestRunItem>,
    @InjectRepository(TestRunArtifact)
    private readonly artifactRepo: Repository<TestRunArtifact>,
    @InjectRepository(TestRunSnapshot)
    private readonly snapshotRepo: Repository<TestRunSnapshot>,
    @InjectRepository(TestRunIngest)
    private readonly ingestRepo: Repository<TestRunIngest>,
    @InjectRepository(TestRunBambooBuild)
    private readonly bambooBuildRepo: Repository<TestRunBambooBuild>,
    @InjectRepository(TestCase)
    private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestSuite)
    private readonly testSuiteRepo: Repository<TestSuite>,
    @InjectRepository(TestSuiteWorkflow)
    private readonly workflowRepo: Repository<TestSuiteWorkflow>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    @InjectRepository(TestSuiteBambooPlan)
    private readonly bambooPlanRepo: Repository<TestSuiteBambooPlan>,
    private readonly config: ConfigService,
    private readonly storage: StorageService,
    private readonly githubService: GithubService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly jira?: JiraService,
    @Optional() private readonly usersService?: UsersService,
    @Optional() @Inject(QA_REPORTS_STORAGE) private readonly qaReportsStorage?: StorageService,
  ) {}

  private async resolveBambooCredentials(actor: AuditActor): Promise<{ baseUrl: string; token: string }> {
    if (!actor.id) {
      throw new BadRequestException('Authenticated user is required to trigger Bamboo builds');
    }
    if (!this.usersService?.resolveBambooCredentials) {
      throw new ServiceUnavailableException('Users service is unavailable');
    }
    return this.usersService.resolveBambooCredentials(actor.id);
  }

  private async queueBambooBuild(
    queueTarget: string,
    credentials: { baseUrl: string; token: string },
    variables?: Record<string, string>,
  ): Promise<BambooQueueResult> {
    const baseUrl = credentials.baseUrl.replace(/\/+$/, '');
    let url = `${baseUrl}/rest/api/latest/queue/${encodeURIComponent(queueTarget)}.json`;
    if (variables && Object.keys(variables).length) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(variables)) {
        qs.set(`bamboo.variable.${k}`, v);
      }
      url += `?${qs.toString()}`;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      const errorText = await res.text();
      throw new BadRequestException(`Failed to queue Bamboo build: ${errorText || res.statusText}`);
    }
    const payload = (await res.json()) as Record<string, any>;
    const buildNumber =
      payload?.buildNumber != null ? String(payload.buildNumber)
      : payload?.buildResult?.number != null ? String(payload.buildResult.number)
      : payload?.buildResultKey ? String(payload.buildResultKey).split('-').slice(-1)[0] ?? null
      : null;
    const buildResultKey =
      payload?.buildResultKey ? String(payload.buildResultKey)
      : payload?.buildResult?.key ? String(payload.buildResult.key)
      : null;
    const buildUrl =
      payload?.link?.href ? String(payload.link.href)
      : payload?.buildResult?.link?.href ? String(payload.buildResult.link.href)
      : null;
    return {
      buildNumber,
      buildResultKey,
      buildUrl,
      queuedAt: new Date(),
    };
  }

  private stripBuildSuffix(name: string): string {
    return name.replace(/\s+#\d+\s*$/, '').trim();
  }

  private runNameWithBuild(name: string, buildNumber: string | null): string {
    const base = this.stripBuildSuffix(name);
    return buildNumber ? `${base} #${buildNumber}` : base;
  }

  private async upsertBambooBuild(
    testRunId: number,
    planKey: string,
    queue: BambooQueueResult,
    triggeredByUserId: number | null,
  ): Promise<TestRunBambooBuild> {
    const existing = await this.bambooBuildRepo.findOne({ where: { testRunId } });
    const entity = this.bambooBuildRepo.create({
      ...(existing ?? {}),
      testRunId,
      planKey,
      buildNumber: queue.buildNumber,
      buildResultKey: queue.buildResultKey,
      buildUrl: queue.buildUrl,
      queuedAt: queue.queuedAt,
      triggeredByUserId,
    });
    return this.bambooBuildRepo.save(entity);
  }

  private assertBambooIngestAuth(authorizationHeader?: string, apiKeyAuth?: boolean): void {
    if (apiKeyAuth) return;
    const expected = this.config.get<string>('BAMBOO_INGEST_BEARER_TOKEN');
    if (!expected) {
      throw new ServiceUnavailableException('BAMBOO_INGEST_BEARER_TOKEN is not configured');
    }
    const token = authorizationHeader?.startsWith('Bearer ')
      ? authorizationHeader.slice('Bearer '.length).trim()
      : '';
    if (!token || token !== expected) {
      throw new BadRequestException('Invalid Bamboo ingest bearer token');
    }
  }

  private pickWorseStatus(
    left: NormalizedIngestResult['status'],
    right: NormalizedIngestResult['status'],
  ): NormalizedIngestResult['status'] {
    const severity: Record<NormalizedIngestResult['status'], number> = {
      passed: 0,
      other: 1,
      skipped: 2,
      failed: 3,
      error: 4,
    };
    return severity[right] > severity[left] ? right : left;
  }

  private asArray<T>(value: T | T[] | undefined | null): T[] {
    if (value == null) return [];
    return Array.isArray(value) ? value : [value];
  }

  private extractXmlNodeText(value: unknown): string {
    if (value == null) return '';
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      return value.map((entry) => this.extractXmlNodeText(entry)).filter(Boolean).join('\n').trim();
    }
    if (typeof value === 'object') {
      const candidate = value as Record<string, unknown>;
      const message = typeof candidate.message === 'string' ? candidate.message.trim() : '';
      const text = this.extractXmlNodeText(candidate['#text']);
      return [message, text].filter(Boolean).join('\n').trim();
    }
    return String(value).trim();
  }

  private parseJunitDurationMs(value: unknown): number | undefined {
    if (value == null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return undefined;
    return Math.round(parsed * 1000);
  }

  private normalizePytestName(name: string): string {
    if (!name.startsWith('test_') || !name.includes('__')) return name;
    const parts = name.slice('test_'.length).split('__');
    return parts
      .map((part) => { const s = part.replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); })
      .join(' - ');
  }

  private parseBambooJunitXml(buffer: Buffer): NormalizedIngestResult[] {
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: '',
      textNodeName: '#text',
      trimValues: true,
      parseTagValue: false,
    });
    let parsed: Record<string, unknown>;
    try {
      parsed = parser.parse(buffer.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw new BadRequestException('Invalid JUnit XML file');
    }

    const suiteRoots = [
      ...this.asArray((parsed.testsuites as Record<string, unknown> | undefined)?.testsuite as Record<string, unknown> | Record<string, unknown>[] | undefined),
      ...this.asArray(parsed.testsuite as Record<string, unknown> | Record<string, unknown>[] | undefined),
    ];
    const aggregated = new Map<string, NormalizedIngestResult>();

    for (const suite of suiteRoots) {
      for (const testcase of this.asArray((suite as Record<string, unknown>).testcase as Record<string, unknown> | Record<string, unknown>[] | undefined)) {
        const node = testcase as Record<string, unknown>;
        const title = typeof node.name === 'string' ? this.normalizePytestName(node.name.trim()) : '';
        if (!title) continue;

        let status: NormalizedIngestResult['status'] = 'passed';
        let errorLog: string | undefined;
        let errorStack: string | undefined;

        if (node.error !== undefined) {
          status = 'error';
          const text = this.extractXmlNodeText(node.error);
          errorLog = text || undefined;
          errorStack = text || undefined;
        } else if (node.failure !== undefined) {
          status = 'failed';
          const text = this.extractXmlNodeText(node.failure);
          errorLog = text || undefined;
          errorStack = text || undefined;
        } else if (node.skipped !== undefined) {
          status = 'skipped';
        }

        const next: NormalizedIngestResult = {
          title,
          status,
          durationMs: this.parseJunitDurationMs(node.time),
          errorLog,
          errorStack,
        };

        const existing = aggregated.get(title);
        if (!existing) {
          aggregated.set(title, next);
          continue;
        }

        const mergedStatus = this.pickWorseStatus(existing.status, next.status);
        aggregated.set(title, {
          ...existing,
          status: mergedStatus,
          durationMs: next.durationMs ?? existing.durationMs,
          errorLog: next.errorLog ?? existing.errorLog,
          errorStack: next.errorStack ?? existing.errorStack,
        });
      }
    }

    const results = Array.from(aggregated.values());
    if (!results.length) {
      throw new BadRequestException('JUnit XML file contains no test cases');
    }
    return results;
  }

  private extractAllureAttachmentTasks(jsonBuffers: Buffer[]): AllureAttachmentTask[] {
    const tasks: AllureAttachmentTask[] = [];
    for (const buf of jsonBuffers) {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
      } catch {
        continue;
      }

      const itemTitle = typeof data.name === 'string' ? data.name.trim() : '';
      if (!itemTitle) continue;

      for (const att of this.asArray(data.attachments as unknown)) {
        const a = att as Record<string, unknown>;
        if (typeof a.source === 'string' && typeof a.type === 'string')
          tasks.push({ itemTitle, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
      }

      for (const step of this.asArray(data.steps as unknown)) {
        const s = step as Record<string, unknown>;
        const stepName = typeof s.name === 'string' ? s.name.trim() : undefined;
        for (const att of this.asArray(s.attachments as unknown)) {
          const a = att as Record<string, unknown>;
          if (typeof a.source === 'string' && typeof a.type === 'string')
            tasks.push({ itemTitle, stepName: stepName || undefined, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
        }
      }
    }
    return tasks;
  }

  private validateJunitIngestFile(file: Express.Multer.File, errorMessage: string): void {
    const filename = file.originalname?.toLowerCase() ?? '';
    const mimetype = file.mimetype?.toLowerCase() ?? '';
    const allowedMime = new Set(['application/xml', 'text/xml', 'text/plain', 'application/octet-stream']);
    if (!filename.endsWith('.xml') && !allowedMime.has(mimetype)) {
      throw new BadRequestException(errorMessage);
    }
  }

  private async ingestJunitXmlFile<T extends ArtifactCapableIngestDto>(
    dto: T,
    file: Express.Multer.File,
    finalizeIngest: (dto: T, authorizationHeader?: string, idempotencyKeyHeader?: string, apiKeyAuth?: boolean) => Promise<TestRun>,
    errorMessage: string,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    this.validateJunitIngestFile(file, errorMessage);
    const results = this.parseBambooJunitXml(file.buffer);
    return finalizeIngest({
      ...dto,
      results,
    } as T, authorizationHeader, idempotencyKeyHeader, apiKeyAuth);
  }

  private buildIngestArtifactStoredName(testRunId: number, itemId: number, idempotencyKey: string, source: string): string {
    return `test-runs/${testRunId}/ingests/${encodeURIComponent(idempotencyKey)}/${itemId}/${encodeURIComponent(source)}`;
  }

  private async persistIngestRecord(prepared: PreparedAutomatedIngest, testRunId: number): Promise<void> {
    if (!prepared.idempotencyKey || prepared.existingRun) {
      return;
    }
    await this.ingestRepo.save(this.ingestRepo.create({
      idempotencyKey: prepared.idempotencyKey,
      testRunId,
      unmatchedTitles: prepared.unmatchedTitles?.length ? prepared.unmatchedTitles : null,
    }));
  }

  private async attachAllureArtifactsToRun(
    run: TestRun,
    tasks: AllureAttachmentTask[],
    zipByBasename: Map<string, ZipFileEntry>,
    idempotencyKey: string,
  ): Promise<void> {
    // DEBUG: artifact (Allure) side task item titles vs run item titles
    const runItemTitles = run.items.map((i) => ({ itemId: i.id, title: (i.snapshotTitle ?? i.testCase?.title ?? '').trim().toLowerCase() }));
    this.logger.log(
      `attachAllureArtifactsToRun run#${run.id} ${tasks.length} allure task(s), ${run.items.length} run item(s): ` +
      `tasks=[${tasks.map((t) => `"${t.itemTitle}"${t.stepName ? ` > ${t.stepName}` : ''}`).join(', ')}] ` +
      `items=[${runItemTitles.map((t) => `#${t.itemId}="${t.title}"`).join(', ')}]`,
    );

    for (const [taskIdx, task] of tasks.entries()) {
      const item = run.items.find(
        (i) => (i.snapshotTitle ?? i.testCase?.title ?? '').trim().toLowerCase() === task.itemTitle.toLowerCase(),
      );
      if (!item) {
        this.logger.warn(
          `attachAllureArtifactsToRun run#${run.id} NO MATCH allure task[${taskIdx}] itemTitle="${task.itemTitle}"` +
          (task.stepName ? ` (step="${task.stepName}")` : ''),
        );
        continue;
      }
      this.logger.log(
        `attachAllureArtifactsToRun run#${run.id} MATCHED allure task[${taskIdx}] "${task.itemTitle}" -> item#${item.id}`,
      );

      let stepIndex: number | null = null;
      if (task.stepName && item.snapshotStepsList?.length) {
        const needle = task.stepName.toLowerCase();
        const matched = item.snapshotStepsList.find((s) => s.text.trim().toLowerCase() === needle);
        stepIndex = matched?.index ?? null;
      }

      const zipEntry = zipByBasename.get(task.source);
      if (!zipEntry || zipEntry.dir) continue;
      const fileBuffer = await zipEntry.async('nodebuffer');

      const key = this.buildIngestArtifactStoredName(run.id, item.id, idempotencyKey, task.source);
      const existingArtifact = await this.artifactRepo.findOne({
        where: {
          testRunItemId: item.id,
          storedName: key,
        },
      });
      if (existingArtifact) continue;
      await this.storage.upload(fileBuffer, key, task.mimeType);
      await this.artifactRepo.save(
        this.artifactRepo.create({
          testRunItemId: item.id,
          originalName: task.displayName,
          storedName: key,
          mimeType: task.mimeType,
          size: fileBuffer.length,
          stepIndex,
        }),
      );
    }
  }

  private async ingestQaArtifact<T extends ArtifactCapableIngestDto>(
    dto: T,
    finalizeIngest: (dto: T, authorizationHeader?: string, idempotencyKeyHeader?: string, apiKeyAuth?: boolean) => Promise<FinalizedAutomatedIngest>,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    if (!this.qaReportsStorage) {
      throw new BadRequestException('QA reports storage is not configured');
    }
    if (!dto.qaReportsArtifact) {
      throw new BadRequestException('qaReportsArtifact path is required');
    }

    const { buffer } = await this.qaReportsStorage.getObjectBuffer(dto.qaReportsArtifact);
    const zip = await JSZip.loadAsync(buffer);

    const junitResults: NormalizedIngestResult[] = [];
    const allureBuffers: Buffer[] = [];
    const zipByBasename = new Map<string, ZipFileEntry>();
    for (const [filename, file] of Object.entries(zip.files)) {
      if (!file.dir) {
        zipByBasename.set(filename.split('/').pop()!, file);
      }
      if (file.dir) continue;
      if (filename.endsWith('.xml')) {
        try {
          junitResults.push(...this.parseBambooJunitXml(await file.async('nodebuffer')));
        } catch {}
      } else if (filename.endsWith('-result.json')) {
        allureBuffers.push(await file.async('nodebuffer'));
      }
    }

    if (!junitResults.length) {
      throw new BadRequestException('No test results found in the artifact zip');
    }

    // DEBUG: artifact (zip) side test-case titles
    const junitTitles = junitResults.map((r) => r.title ?? '(no title)');
    const allureTitles = allureBuffers.length
      ? this.extractAllureAttachmentTasks(allureBuffers).map((t) => `${t.itemTitle}${t.stepName ? ` > ${t.stepName}` : ''}`)
      : [];
    this.logger.log(
      `ingestQaArtifact artifact titles (junit=${junitTitles.length}, allure=${allureTitles.length}): ` +
      `junit=[${junitTitles.join(' | ')}] allure=[${allureTitles.join(' | ')}]`,
    );

    const finalized = await finalizeIngest({
      ...dto,
      results: junitResults,
    } as T, authorizationHeader, idempotencyKeyHeader, apiKeyAuth);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    const tasks = this.extractAllureAttachmentTasks(allureBuffers);
    await this.attachAllureArtifactsToRun(finalized.run, tasks, zipByBasename, finalized.prepared.idempotencyKey!);
    await this.persistIngestRecord(finalized.prepared, finalized.run.id);
    return this.findOne(finalized.run.id);
  }

  private async prepareAutomatedIngest(
    params: {
      runId: number;
      results: NormalizedIngestResult[];
      unmatchedTitles?: string[];
      idempotencyKey?: string;
    },
    idempotencyKeyHeader?: string,
  ): Promise<PreparedAutomatedIngest> {
    const idempotencyKey = params.idempotencyKey?.trim() || idempotencyKeyHeader?.trim();
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency key is required (x-idempotency-key header or payload idempotencyKey)');
    }

    const existingIngest = await this.ingestRepo.findOne({ where: { idempotencyKey } });
    if (existingIngest) {
      return { existingRun: await this.findOne(existingIngest.testRunId), idempotencyKey };
    }

    const run = await this.findOne(params.runId);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Ingest is only supported for automated runs');
    }

    // DEBUG: test-run side item titles (what the artifact will be matched against)
    const runItemTitles = run.items.map((i) => ({
      itemId: i.id,
      testCaseId: i.testCaseId ?? null,
      title: (i.snapshotTitle ?? i.testCase?.title ?? '').trim() || '(no title)',
    }));
    this.logger.log(
      `prepareAutomatedIngest run#${run.id} ${runItemTitles.length} item(s) in test run: ` +
      runItemTitles.map((t) => `#${t.itemId}(tc=${t.testCaseId})="${t.title}"`).join(', '),
    );
    this.logger.log(
      `prepareAutomatedIngest run#${run.id} incoming ${params.results.length} result(s): ` +
      params.results.map((r, idx) => `[${idx}] tcId=${r.testCaseId ?? 'n/a'} title="${(r.title ?? '').trim()}" status=${r.status}`).join(' | '),
    );

    const matched = new Set<number>();
    const unmatchedFromResults: string[] = [];
    for (const result of params.results) {
      let item = result.testCaseId
        ? run.items.find((entry) => entry.testCaseId === result.testCaseId)
        : undefined;
      if (!item && result.title) {
        const needle = result.title.trim().toLowerCase();
        item = run.items.find((entry) => (entry.snapshotTitle ?? entry.testCase?.title ?? '').trim().toLowerCase() === needle);
      }
      if (!item) {
        if (result.title?.trim()) unmatchedFromResults.push(result.title.trim());
        this.logger.warn(
          `prepareAutomatedIngest run#${run.id} NO MATCH for result tcId=${result.testCaseId ?? 'n/a'} title="${(result.title ?? '').trim()}"`,
        );
        continue;
      }

      this.logger.log(
        `prepareAutomatedIngest run#${run.id} MATCHED result tcId=${result.testCaseId ?? 'n/a'} "${(result.title ?? '').trim()}" -> item#${item.id} (tc=${item.testCaseId ?? 'n/a'}) "${(item.snapshotTitle ?? item.testCase?.title ?? '').trim()}"`,
      );
      item.executionStatus = result.status;
      const itemRowCount = countExpandedScenarios(extractRawContent(item.snapshotSteps));
      if (itemRowCount > 1) {
        item.outlineExecutionStatuses = Array.from({ length: itemRowCount }, (_, i) => ({
          row: i,
          status: result.status as ExecutionStatus,
        }));
      }
      item.duration = result.durationMs ?? item.duration;
      item.errorLog = result.errorLog ?? null;
      item.errorStack = result.errorStack ?? null;
      matched.add(item.id);
    }

    const missingItems = run.items.filter((item) => !matched.has(item.id));
    for (const item of missingItems) {
      if (item.executionStatus === 'not_executed') {
        item.executionStatus = 'skipped';
        const missingRowCount = countExpandedScenarios(extractRawContent(item.snapshotSteps));
        if (missingRowCount > 1) {
          item.outlineExecutionStatuses = Array.from({ length: missingRowCount }, (_, i) => ({
            row: i,
            status: 'skipped' as ExecutionStatus,
          }));
        }
      }
    }
    await this.itemRepo.save(run.items);

    const allItems = await this.itemRepo.find({ where: { testRunId: run.id } });
    const summary = this.computeExecutionSummary(allItems);
    const unmatchedTitles = Array.from(
      new Set([
        ...(params.unmatchedTitles ?? []),
        ...unmatchedFromResults,
      ].map((title) => title.trim()).filter((title) => title.length > 0)),
    );

    return { run, idempotencyKey, summary, unmatchedTitles };
  }

  async findByProject(projectId: number, query?: QueryTestRunDto): Promise<{ data: TestRun[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const page = query?.page ?? 1;
    const limit = query?.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.runRepo
      .createQueryBuilder('run')
      .leftJoinAndSelect('run.testSuiteWorkflow', 'testSuiteWorkflow')
      .leftJoinAndSelect('run.testSuiteBambooPlan', 'testSuiteBambooPlan')
      .leftJoinAndSelect('run.bambooBuild', 'bambooBuild')
      .leftJoinAndSelect('run.items', 'item')
      .andWhere('run.projectId = :projectId', { projectId });

    if (query?.q) {
      qb.andWhere('run.name ILIKE :q', { q: `%${query.q}%` });
    }
    if (query?.testSuiteId) {
      qb.andWhere('run.testSuiteId = :testSuiteId', { testSuiteId: query.testSuiteId });
    }
    if (query?.status) {
      qb.andWhere('run.status = :status', { status: query.status });
    }
    if (query?.executionMode) {
      qb.andWhere('run.executionMode = :executionMode', { executionMode: query.executionMode });
    }
    if (query?.branch) {
      qb.andWhere('run.branch ILIKE :branch', { branch: `%${query.branch}%` });
    }
    if (query?.from) {
      const fromDate = new Date(query.from);
      if (!isNaN(fromDate.getTime())) {
        qb.andWhere('run.createdAt >= :fromDate', { fromDate });
      }
    }
    if (query?.to) {
      const toDate = new Date(query.to);
      if (!isNaN(toDate.getTime())) {
        qb.andWhere('run.createdAt <= :toDate', { toDate });
      }
    }

    qb.orderBy('run.createdAt', 'DESC').skip(skip).take(limit);
    const [data, total] = await qb.getManyAndCount();
    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async findByTestCase(
    testCaseId: number,
    limit = 6,
  ): Promise<{ id: number; name: string; status: string; executionStatus: string; createdAt: Date }[]> {
    const items = await this.itemRepo.find({
      where: { testCaseId },
      relations: ['testRun'],
      order: { testRun: { createdAt: 'DESC' } },
      take: limit,
    });
    return items.map((item) => ({
      id: item.testRun.id,
      name: item.testRun.name,
      status: item.testRun.status,
      executionStatus: item.executionStatus,
      createdAt: item.testRun.createdAt,
    }));
  }

  async findOne(id: number): Promise<TestRun> {
    const run = await this.runRepo.findOne({
      where: { id },
      relations: [
        'testSuiteWorkflow',
        'testSuiteBambooPlan',
        'bambooBuild',
        'items',
        'items.testCase',
        'items.testCase.folder',
        'items.testCase.folder.parent',
        'items.testCase.folder.parent.parent',
        'items.artifacts',
      ],
    });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    return run;
  }

  async findTestCaseList(id: number): Promise<string[]> {
    const items = await this.itemRepo.find({
      where: { testRunId: id },
      select: ['snapshotTitle'],
      order: { id: 'ASC' },
    });
    return items.map((i) => i.snapshotTitle);
  }

  async create(projectId: number, dto: CreateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    if (!dto.testCaseIds?.length) {
      throw new BadRequestException('At least one test case must be selected');
    }

    const selectedTestCaseIds = [...new Set(dto.testCaseIds)];
    const testCases = await this.testCaseRepo.findByIds(selectedTestCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = selectedTestCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }

    let testSuiteId = dto.testSuiteId ?? null;
    if (testSuiteId) {
      const suite = await this.testSuiteRepo.findOne({ where: { id: testSuiteId, projectId } });
      if (!suite) {
        throw new NotFoundException(`Test suite #${testSuiteId} not found`);
      }
    } else {
      const defaultSuite = await this.testSuiteRepo.findOne({ where: { projectId, isDefault: true } });
      testSuiteId = defaultSuite?.id ?? null;
    }

    const testSuiteWorkflowId = dto.testSuiteWorkflowId ?? null;
    const testSuiteBambooPlanId = dto.testSuiteBambooPlanId ?? null;
    if (testSuiteWorkflowId && testSuiteBambooPlanId) {
      throw new BadRequestException('Only one of testSuiteWorkflowId or testSuiteBambooPlanId can be set');
    }
    if (testSuiteWorkflowId) {
      const workflow = await this.workflowRepo.findOne({ where: { id: testSuiteWorkflowId, suiteId: testSuiteId ?? undefined } });
      if (!workflow) throw new NotFoundException(`Workflow #${testSuiteWorkflowId} not found for selected suite`);
    }
    if (testSuiteBambooPlanId) {
      const plan = await this.bambooPlanRepo.findOne({ where: { id: testSuiteBambooPlanId, suiteId: testSuiteId ?? undefined } });
      if (!plan) throw new NotFoundException(`Bamboo plan #${testSuiteBambooPlanId} not found for selected suite`);
    }

    const run = this.runRepo.create({
      name: dto.name,
      description: dto.description ?? null,
      status: dto.executionMode === 'automated' ? 'created' : 'not_started',
      projectId,
      testSuiteId,
      testSuiteWorkflowId,
      testSuiteBambooPlanId,
      executionMode: dto.executionMode ?? 'manual',
      scope: dto.scope ?? 'subset',
      scopeFilter: dto.scopeFilter ?? null,
      branch: dto.branch ?? null,
      commit: dto.commit ?? null,
    });
    const savedRun = await this.runRepo.save(run);

    const snapshots = testCases.map((tc) =>
      this.snapshotRepo.create({
        testRunId: savedRun.id,
        testCaseId: tc.id,
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      }),
    );
    const savedSnapshots = await this.snapshotRepo.save(snapshots);
    const snapshotByTestCaseId = new Map<number, TestRunSnapshot>(
      savedSnapshots
        .filter((snapshot) => snapshot.testCaseId != null)
        .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
    );

    const items = testCases.map((tc) =>
      this.itemRepo.create({
        testRunId: savedRun.id,
        testCaseId: tc.id,
        testRunSnapshotId: snapshotByTestCaseId.get(tc.id)?.id ?? null,
        snapshotTitle: snapshotByTestCaseId.get(tc.id)?.snapshotTitle ?? tc.title,
        snapshotSteps: snapshotByTestCaseId.get(tc.id)?.snapshotSteps ?? { rawContent: tc.content ?? '' },
        snapshotStepsList: tc.content ? parseStepsWithTables(tc.content) : null,
        snapshotTags:
          snapshotByTestCaseId.get(tc.id)?.snapshotTags ??
          (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: snapshotByTestCaseId.get(tc.id)?.snapshotFolderId ?? tc.folderId ?? null,
        executionStatus: 'not_executed',
        outlineExecutionStatuses: null,
        assignedTo: null,
        notes: null,
      }),
    );
    await this.itemRepo.save(items);

    const result = await this.findOne(savedRun.id);
    this.auditLog?.log('TestRun', result.id, result.projectId, 'created', actor, {
      after: snapshotTestRun(result),
      testCaseIds: selectedTestCaseIds,
    });
    return result;
  }

  async update(id: number, dto: UpdateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);

    if (dto.status && dto.status !== run.status) {
    }

    if (dto.testSuiteId !== undefined) {
      const suite = await this.testSuiteRepo.findOne({ where: { id: dto.testSuiteId, projectId: run.projectId } });
      if (!suite) {
        throw new NotFoundException(`Test suite #${dto.testSuiteId} not found`);
      }
    }

    if (dto.testSuiteWorkflowId !== undefined && dto.testSuiteBambooPlanId !== undefined && dto.testSuiteWorkflowId && dto.testSuiteBambooPlanId) {
      throw new BadRequestException('Only one of testSuiteWorkflowId or testSuiteBambooPlanId can be set');
    }

    const targetSuiteId = dto.testSuiteId ?? run.testSuiteId;
    if (dto.testSuiteWorkflowId !== undefined && dto.testSuiteWorkflowId) {
      const workflow = await this.workflowRepo.findOne({ where: { id: dto.testSuiteWorkflowId, suiteId: targetSuiteId ?? undefined } });
      if (!workflow) throw new NotFoundException(`Workflow #${dto.testSuiteWorkflowId} not found for selected suite`);
    }
    if (dto.testSuiteBambooPlanId !== undefined && dto.testSuiteBambooPlanId) {
      const plan = await this.bambooPlanRepo.findOne({ where: { id: dto.testSuiteBambooPlanId, suiteId: targetSuiteId ?? undefined } });
      if (!plan) throw new NotFoundException(`Bamboo plan #${dto.testSuiteBambooPlanId} not found for selected suite`);
    }

    Object.assign(run, dto);
    await this.runRepo.save(run);
    const updated = await this.findOne(id);
    const after = snapshotTestRun(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);
    const { id: runId, projectId } = run;
    for (const item of run.items) {
      for (const artifact of item.artifacts) {
        await this.storage.delete(artifact.storedName);
      }
    }
    await this.runRepo.remove(run);
    this.auditLog?.log('TestRun', runId, projectId, 'deleted', actor, { before });
  }

  async syncSnapshots(
    id: number,
    mode: 'all' | 'not_executed_only',
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRun> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);

    const targetItems = mode === 'all'
      ? run.items
      : run.items.filter((item) => item.executionStatus === 'not_executed');

    if (!targetItems.length) {
      return run;
    }

    const testCaseIds = [...new Set(targetItems.map((item) => item.testCaseId))];
    const testCases = await this.testCaseRepo.find({ where: { id: In(testCaseIds) }, relations: ['tags'] });
    const testCaseById = new Map(testCases.map((tc) => [tc.id, tc]));

    const artifactItemIdsToDelete = mode === 'all' ? targetItems.map((item) => item.id) : [];
    if (artifactItemIdsToDelete.length) {
      const artifacts = await this.artifactRepo.find({ where: { testRunItemId: In(artifactItemIdsToDelete) } });
      for (const artifact of artifacts) {
        await this.storage.delete(artifact.storedName);
      }
      if (artifacts.length) {
        await this.artifactRepo.remove(artifacts);
      }
    }

    for (const item of targetItems) {
      const tc = testCaseById.get(item.testCaseId);
      if (!tc) continue;

      const snapshotPayload = {
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      };

      if (item.testRunSnapshotId) {
        const snap = await this.snapshotRepo.findOne({ where: { id: item.testRunSnapshotId, testRunId: run.id } });
        if (snap) {
          Object.assign(snap, snapshotPayload);
          await this.snapshotRepo.save(snap);
        }
      } else {
        const created = await this.snapshotRepo.save(this.snapshotRepo.create({
          testRunId: run.id,
          testCaseId: tc.id,
          ...snapshotPayload,
        }));
        item.testRunSnapshotId = created.id;
      }

      item.snapshotTitle = snapshotPayload.snapshotTitle;
      item.snapshotSteps = snapshotPayload.snapshotSteps;
      item.snapshotStepsList = tc.content ? parseStepsWithTables(tc.content) : null;
      item.snapshotTags = snapshotPayload.snapshotTags;
      item.snapshotFolderId = snapshotPayload.snapshotFolderId;

      if (mode === 'all') {
        item.executionStatus = 'not_executed';
        item.stepStatuses = null;
        item.outlineExecutionStatuses = null;
        item.notes = null;
        item.duration = null;
        item.errorLog = null;
        item.errorStack = null;
        item.retryCount = 0;
        item.attachments = null;
        item.jiraTicketId = null;
        item.jiraCommentId = null;
        item.jiraPostedAt = null;
      }
    }

    await this.itemRepo.save(targetItems);

    if (mode === 'all') {
      if (run.executionMode === 'manual') {
        run.status = 'not_started';
        run.startedAt = null;
        run.finishedAt = null;
      } else {
        run.status = 'created';
        run.startedAt = null;
        run.finishedAt = null;
      }
      run.callbackReceivedAt = null;
      run.githubRunId = null;
      run.githubWorkflowUrl = null;
      run.githubCheckRunId = null;
      run.githubActorUserId = null;
      await this.runRepo.save(run);
    }

    const updated = await this.findOne(id);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'sync_snapshots',
      mode,
      syncedItemCount: targetItems.length,
      before,
      after,
      changes: computeDiff(before, after),
    });
    return updated;
  }

  async dispatchToGithub(id: number, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.findOne(id);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Only automated test runs can be dispatched to GitHub');
    }

    const suite = run.testSuiteId
      ? await this.testSuiteRepo.findOne({ where: { id: run.testSuiteId, projectId: run.projectId } })
      : null;
    if (!suite) throw new BadRequestException('Test suite is required to dispatch automated run');

    if (!actor.id) {
      throw new BadRequestException('Authenticated user is required to dispatch GitHub workflow');
    }
    const githubToken = await this.usersService.resolveGithubToken(actor.id);
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }

    const project = await this.projectRepo.findOne({ where: { id: run.projectId } });
    const repoOwner = project?.githubRepoOwner?.trim();
    if (!repoOwner) {
      throw new BadRequestException('Project GitHub owner is not configured. Set it in Project Settings → GitHub.');
    }

    const selectedWorkflow = run.testSuiteWorkflowId
      ? await this.workflowRepo.findOne({ where: { id: run.testSuiteWorkflowId, suiteId: suite.id } })
      : null;
    const repoName = selectedWorkflow?.githubRepoName?.trim();
    if (!repoName) {
      throw new BadRequestException('Workflow GitHub repository is not configured');
    }

    const branch = (run.branch ?? selectedWorkflow?.defaultBranch ?? 'main').trim();
    const workflowPath = this.normalizeWorkflowPath(selectedWorkflow?.workflowFile ?? '');
    if (!workflowPath) {
      throw new BadRequestException('Suite workflow file is required before dispatch');
    }

    const before = snapshotTestRun(run);
    const testsaurusTestCases = run.items
      .map((item) => item.testCase?.refId?.trim())
      .filter((ref): ref is string => Boolean(ref))
      .join(',');
    const dispatchResponse = await fetch(
      `https://api.github.com/repos/${repoOwner}/${repoName}/actions/workflows/${encodeURIComponent(workflowPath)}/dispatches`,
      {
        method: 'POST',
        headers: this.githubService.headers(githubToken),
        body: JSON.stringify({
          ref: branch,
          inputs: {
            testsaurusRunId: String(run.id),
            testsaurusProjectId: String(run.projectId),
            testsaurusSuiteId: String(suite.id),
            testsaurusTestCases,
          },
        }),
      },
    );
    if (!dispatchResponse.ok) {
      const errorText = await dispatchResponse.text();
      throw new BadRequestException(`GitHub workflow dispatch failed: ${errorText}`);
    }

    run.status = 'pending';
    run.startedAt = run.startedAt ?? new Date();
    run.commit = run.commit ?? null;
    run.githubActorUserId = actor.id;
    const correlated = await this.findLatestGithubRun(repoOwner, repoName, workflowPath, branch, githubToken);
    if (correlated?.id) {
      run.githubRunId = String(correlated.id);
      run.githubWorkflowUrl = correlated.html_url ?? null;
    }

    if (run.commit) {
      const check = await this.createOrUpdateGithubCheck(
        {
          owner: repoOwner,
          repo: repoName,
          token: githubToken,
          headSha: run.commit,
        },
        {
          status: 'in_progress',
          detailsUrl: run.githubWorkflowUrl ?? undefined,
          outputTitle: `Testsaurus Run #${run.id}`,
          outputSummary: 'Run dispatched from Testsaurus. Waiting for ingest results.',
        },
        run.githubCheckRunId ?? undefined,
      );
      if (check?.id) {
        run.githubCheckRunId = String(check.id);
      }
    }

    await this.runRepo.save(run);
    const updated = await this.findOne(run.id);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_dispatch',
      before,
      after,
      changes: computeDiff(before, after),
      github: { repoOwner, repoName, branch, workflowPath },
    });
    return updated;
  }

  async runNewBambooBuild(id: number, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const sourceRun = await this.findOne(id);
    if (sourceRun.executionMode !== 'automated') {
      throw new BadRequestException('Only automated test runs can trigger Bamboo builds');
    }
    const planKey = sourceRun.testSuiteBambooPlan?.planKey?.trim();
    if (!planKey) {
      throw new BadRequestException('Test run is not mapped to a Bamboo plan');
    }

    const newRun = await this.runRepo.save(this.runRepo.create({
      name: sourceRun.name,
      description: sourceRun.description ?? null,
      status: 'pending',
      projectId: sourceRun.projectId,
      testSuiteId: sourceRun.testSuiteId ?? null,
      testSuiteWorkflowId: sourceRun.testSuiteWorkflowId ?? null,
      testSuiteBambooPlanId: sourceRun.testSuiteBambooPlanId ?? null,
      executionMode: sourceRun.executionMode ?? 'automated',
      scope: sourceRun.scope ?? 'subset',
      scopeFilter: sourceRun.scopeFilter ?? null,
      branch: sourceRun.branch ?? null,
      commit: sourceRun.commit ?? null,
      startedAt: null,
      finishedAt: null,
      callbackReceivedAt: null,
      githubRunId: null,
      githubWorkflowUrl: null,
      githubCheckRunId: null,
    }));

    const credentials = await this.resolveBambooCredentials(actor);
    const queue = await this.queueBambooBuild(planKey, credentials, { QA_TEST_RUN_ID: String(newRun.id) });
    newRun.name = this.runNameWithBuild(sourceRun.name, queue.buildNumber);
    await this.runRepo.save(newRun);

    const sourceItems = sourceRun.items ?? [];
    const snapshotInserts = sourceItems.map((item) =>
      this.snapshotRepo.create({
        testRunId: newRun.id,
        testCaseId: item.testCaseId,
        snapshotTitle: item.snapshotTitle ?? item.testCase?.title ?? 'Untitled',
        snapshotSteps: item.snapshotSteps ?? { rawContent: item.testCase?.content ?? '' },
        snapshotTags: item.snapshotTags ?? [],
        snapshotFolderId: item.snapshotFolderId ?? item.testCase?.folderId ?? null,
      }),
    );
    const savedSnapshots = snapshotInserts.length ? await this.snapshotRepo.save(snapshotInserts) : [];
    const snapshotByCaseId = new Map<number, TestRunSnapshot>(
      savedSnapshots
        .filter((snapshot) => snapshot.testCaseId != null)
        .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
    );
    const itemInserts = sourceItems.map((item) =>
      this.itemRepo.create({
        testRunId: newRun.id,
        testCaseId: item.testCaseId,
        testRunSnapshotId: snapshotByCaseId.get(item.testCaseId)?.id ?? null,
        snapshotTitle: item.snapshotTitle ?? item.testCase?.title ?? 'Untitled',
        snapshotSteps: item.snapshotSteps ?? { rawContent: item.testCase?.content ?? '' },
        snapshotTags: item.snapshotTags ?? [],
        snapshotFolderId: item.snapshotFolderId ?? item.testCase?.folderId ?? null,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
        stepStatuses: null,
        outlineExecutionStatuses: null,
      }),
    );
    if (itemInserts.length) {
      await this.itemRepo.save(itemInserts);
    }

    await this.upsertBambooBuild(newRun.id, planKey, queue, actor.id);
    const createdRun = await this.findOne(newRun.id);
    this.auditLog?.log('TestRun', createdRun.id, createdRun.projectId, 'updated', actor, {
      action: 'bamboo_run_new',
      after: snapshotTestRun(createdRun),
      bamboo: { planKey, buildResultKey: queue.buildResultKey, buildNumber: queue.buildNumber },
    });
    return createdRun;
  }

  async rerunBambooBuild(id: number, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.findOne(id);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Only automated test runs can re-run Bamboo builds');
    }
    const existing = await this.bambooBuildRepo.findOne({ where: { testRunId: run.id } });
    if (!existing) {
      throw new BadRequestException('No Bamboo build metadata found for this test run');
    }

    const before = snapshotTestRun(run);
    const credentials = await this.resolveBambooCredentials(actor);
    const queueTarget = existing.buildResultKey ?? `${existing.planKey}-${existing.buildNumber ?? ''}`.replace(/-$/, '');
    const queue = await this.queueBambooBuild(queueTarget, credentials, { QA_TEST_RUN_ID: String(run.id) });
    await this.upsertBambooBuild(run.id, existing.planKey, queue, actor.id);

    run.name = this.runNameWithBuild(run.name, queue.buildNumber ?? existing.buildNumber);
    run.status = 'pending';
    run.startedAt = null;
    run.finishedAt = null;
    run.callbackReceivedAt = null;
    run.githubRunId = null;
    run.githubWorkflowUrl = null;
    run.githubCheckRunId = null;
    run.githubActorUserId = null;
    await this.runRepo.save(run);
    const updated = await this.findOne(run.id);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'bamboo_rerun',
      before,
      after: snapshotTestRun(updated),
      changes: computeDiff(before, snapshotTestRun(updated)),
      bamboo: { planKey: existing.planKey, buildResultKey: queue.buildResultKey, buildNumber: queue.buildNumber },
    });
    return updated;
  }

  async ingestBambooResults(
    dto: IngestBambooResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    const finalized = await this.finalizeBambooResults(dto, authorizationHeader, idempotencyKeyHeader, apiKeyAuth);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    await this.persistIngestRecord(finalized.prepared, finalized.run.id);
    return this.findOne(finalized.run.id);
  }

  private async finalizeBambooResults(
    dto: IngestBambooResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<FinalizedAutomatedIngest> {
    this.assertBambooIngestAuth(authorizationHeader, apiKeyAuth);
    if (!dto.results?.length) {
      throw new BadRequestException('At least one Bamboo ingest result is required');
    }

    const prepared = await this.prepareAutomatedIngest({
      runId: dto.runId,
      idempotencyKey: dto.idempotencyKey,
      results: dto.results,
      unmatchedTitles: dto.unmatchedTitles,
    }, idempotencyKeyHeader);
    if (prepared.existingRun) {
      return { run: prepared.existingRun, prepared };
    }

    const run = prepared.run!;
    const summary = prepared.summary!;
    const failCount = (summary.byExecutionStatus.failed ?? 0) + (summary.byExecutionStatus.error ?? 0);
    run.status = failCount > 0 ? 'failed' : 'completed';
    run.branch = dto.branch ?? run.branch;
    run.commit = dto.commitSha ?? run.commit;
    run.callbackReceivedAt = new Date();
    run.finishedAt = new Date();
    await this.runRepo.save(run);

    const existingBuild = await this.bambooBuildRepo.findOne({ where: { testRunId: run.id } });
    if (existingBuild) {
      await this.bambooBuildRepo.save(this.bambooBuildRepo.create({
        ...existingBuild,
        buildNumber: dto.buildNumber ?? existingBuild.buildNumber,
        buildResultKey: dto.buildResultKey ?? existingBuild.buildResultKey,
        buildUrl: dto.buildUrl ?? existingBuild.buildUrl,
      }));
    }

    return { run, prepared };
  }

  async ingestBambooJunitFile(
    dto: IngestBambooResultsDto,
    file: Express.Multer.File,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    return this.ingestJunitXmlFile(
      dto,
      file,
      (nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth) =>
        this.ingestBambooResults(nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth),
      'Bamboo ingest file must be an XML report',
      authorizationHeader,
      idempotencyKeyHeader,
      apiKeyAuth,
    );
  }

  async ingestBambooQaArtifact(
    dto: IngestBambooResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    return this.ingestQaArtifact(
      dto,
      (nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth) =>
        this.finalizeBambooResults(nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth),
      authorizationHeader,
      idempotencyKeyHeader,
      apiKeyAuth,
    );
  }

  async ingestGithubJunitFile(
    dto: IngestTestRunResultsDto,
    file: Express.Multer.File,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    return this.ingestJunitXmlFile(
      dto,
      file,
      (nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth) =>
        this.ingestGithubResults(nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth),
      'GitHub ingest file must be an XML report',
      authorizationHeader,
      idempotencyKeyHeader,
      apiKeyAuth,
    );
  }

  async ingestGithubQaArtifact(
    dto: IngestTestRunResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    return this.ingestQaArtifact(
      dto,
      (nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth) =>
        this.finalizeGithubResults(nextDto, nextAuth, nextIdempotencyKey, nextApiKeyAuth),
      authorizationHeader,
      idempotencyKeyHeader,
      apiKeyAuth,
    );
  }

  async ingestGithubResults(
    dto: IngestTestRunResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<TestRun> {
    const finalized = await this.finalizeGithubResults(dto, authorizationHeader, idempotencyKeyHeader, apiKeyAuth);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    await this.persistIngestRecord(finalized.prepared, finalized.run.id);
    return this.findOne(finalized.run.id);
  }

  private async finalizeGithubResults(
    dto: IngestTestRunResultsDto,
    authorizationHeader?: string,
    idempotencyKeyHeader?: string,
    apiKeyAuth?: boolean,
  ): Promise<FinalizedAutomatedIngest> {
    this.assertIngestAuth(authorizationHeader, apiKeyAuth);
    if (!dto.results?.length) {
      throw new BadRequestException('At least one GitHub ingest result is required');
    }
    const prepared = await this.prepareAutomatedIngest({
      runId: dto.runId,
      idempotencyKey: dto.idempotencyKey,
      results: dto.results,
      unmatchedTitles: dto.unmatchedTitles,
    }, idempotencyKeyHeader);
    if (prepared.existingRun) {
      return { run: prepared.existingRun, prepared };
    }

    const run = prepared.run!;
    const summary = prepared.summary!;
    const failCount = (summary.byExecutionStatus.failed ?? 0) + (summary.byExecutionStatus.error ?? 0);
    run.status = failCount > 0 ? 'failed' : 'completed';
    run.githubRunId = dto.githubRunId ?? run.githubRunId;
    run.githubWorkflowUrl = dto.githubWorkflowUrl ?? run.githubWorkflowUrl;
    run.branch = dto.branch ?? run.branch;
    run.commit = dto.commitSha ?? run.commit;
    run.callbackReceivedAt = new Date();
    run.finishedAt = new Date();
    await this.publishGithubCheck(run, summary, failCount > 0 ? 'failure' : 'success');
    await this.runRepo.save(run);
    return { run, prepared };
  }

  async updateItem(id: number, dto: UpdateTestRunItemDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRunItem> {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
    });
    if (!item) throw new NotFoundException(`Test run item #${id} not found`);

    const result = await this.applyItemUpdate(item, dto, actor);
    return result.item;
  }

  async updateItemInRun(
    testRunId: number,
    itemId: number,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRunItemUpdateResult> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId, testRunId },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
    });
    if (!item) {
      throw new NotFoundException(`Test run item #${itemId} not found for run #${testRunId}`);
    }

    return this.applyItemUpdate(item, dto, actor);
  }

  private async applyItemUpdate(
    item: TestRunItem,
    dto: UpdateTestRunItemDto,
    actor: AuditActor,
  ): Promise<TestRunItemUpdateResult> {

    if (dto.stepStatuses !== undefined && dto.stepStatuses !== null) {
      if (Array.isArray(dto.stepStatuses)) {
        if (!dto.stepStatuses.every(isStepStatusRecord)) {
          throw new BadRequestException('stepStatuses must be an array of step status records');
        }
        item.stepStatuses = JSON.stringify(dto.stepStatuses);
      } else if (typeof dto.stepStatuses === 'string') {
        let parsed: unknown;
        try {
          parsed = JSON.parse(dto.stepStatuses);
        } catch {
          throw new BadRequestException('stepStatuses must be valid JSON');
        }
        if (!Array.isArray(parsed) || !parsed.every(isStepStatusRecord)) {
          throw new BadRequestException('stepStatuses must be a JSON array of step status records');
        }
        item.stepStatuses = dto.stepStatuses;
      }
    }

    const rawContent = extractRawContent(item.snapshotSteps);
    const outlineRowCount = outlineRowCountFromContent(rawContent);
    const isOutline = outlineRowCount > 1;

    let nextOutlineStatuses: { row: number; status: ExecutionStatus; name?: string }[] | null | undefined;
    if (dto.outlineExecutionStatuses !== undefined) {
      const providedOutlineStatuses = normalizeOutlineExecutionStatuses(dto.outlineExecutionStatuses);
      nextOutlineStatuses =
        providedOutlineStatuses === null
          ? null
          : mergeOutlineExecutionStatuses(item.outlineExecutionStatuses, providedOutlineStatuses);
    }

    const legacyExecutionStatus = item.executionStatus;
    const before = snapshotTestRunItem(item);

    if (dto.executionStatus !== undefined) {
      item.executionStatus = dto.executionStatus;
      const hasStepUpdate = dto.stepStatuses !== undefined && dto.stepStatuses !== null;
      const hasExplicitRowStatuses = dto.outlineExecutionStatuses !== undefined;
      // Default applyToAllOutlineRows: only treat as "list-view apply to all"
      // when no per-row / per-step payload accompanies the status change.
      const applyToAll = dto.applyToAllOutlineRows ?? !hasStepUpdate;

      if (isOutline && !hasExplicitRowStatuses && (applyToAll || hasStepUpdate)) {
        const existingMap = new Map<number, ExecutionStatus>();
        const existingNames = new Map<number, string>();
        if (item.outlineExecutionStatuses) {
          for (const e of item.outlineExecutionStatuses) {
            existingMap.set(e.row, e.status);
            if (typeof e.name === 'string') existingNames.set(e.row, e.name);
          }
        }
        for (let i = 0; i < outlineRowCount; i++) {
          if (!existingMap.has(i)) existingMap.set(i, legacyExecutionStatus);
        }
        if (applyToAll) {
          for (let i = 0; i < outlineRowCount; i++) existingMap.set(i, dto.executionStatus!);
        } else if (hasStepUpdate) {
          const parsedSteps = Array.isArray(dto.stepStatuses)
            ? (dto.stepStatuses as Array<{ outlineRow?: number }>)
            : (() => {
                try { return JSON.parse(dto.stepStatuses as string) as Array<{ outlineRow?: number }>; }
                catch { return []; }
              })();
          const touchedRows = new Set<number>();
          for (const s of parsedSteps) {
            if (s && typeof s.outlineRow === 'number' && Number.isFinite(s.outlineRow)) {
              touchedRows.add(s.outlineRow);
            }
          }
          if (touchedRows.size > 0) {
            for (const row of touchedRows) existingMap.set(row, dto.executionStatus!);
          }
        }
        nextOutlineStatuses = Array.from(existingMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([row, status]) => ({
            row,
            status,
            ...(existingNames.has(row) ? { name: existingNames.get(row) } : {}),
          }));
      }
    }
    if (nextOutlineStatuses !== undefined && nextOutlineStatuses !== null) {
      item.outlineExecutionStatuses = nextOutlineStatuses;
    }

    // Auto-compute the parent (Scenario Outline) status from the sub-scenarios
    // when the caller did not pin an explicit `executionStatus`. The user can
    // still override manually by sending `executionStatus` in the payload.
    // We consider both the per-row `outlineExecutionStatuses` and the per-step
    // `stepStatuses` so a per-step click also updates the parent.
    if (dto.executionStatus === undefined && outlineRowCount > 1) {
      const rowStatuses: ExecutionStatus[] = [];
      for (let i = 0; i < outlineRowCount; i++) {
        rowStatuses.push(deriveRowStatusFromItem(item, i));
      }
      const aggregate = computeAggregateOutlineStatus(item, outlineRowCount);
      this.logger.log(
        `[auto-compute] item#${item.id} outlineRowCount=${outlineRowCount} rowStatuses=${JSON.stringify(rowStatuses)} -> aggregate=${aggregate ?? 'no-change'} previous=${legacyExecutionStatus}`,
      );
      if (aggregate) {
        item.executionStatus = aggregate;
      }
    } else {
      this.logger.log(
        `[auto-compute] SKIP item#${item.id} dto.executionStatus=${dto.executionStatus ?? 'undefined'} outlineRowCount=${outlineRowCount}`,
      );
    }

    if (dto.assignedTo !== undefined) item.assignedTo = dto.assignedTo;
    if (dto.notes !== undefined) item.notes = dto.notes;
    const saved = await this.itemRepo.save(item);

    const run = await this.runRepo.findOne({ where: { id: saved.testRunId } });
    let runItems: TestRunItem[] = [];
    if (run) {
      runItems = await this.itemRepo.find({ where: { testRunId: run.id } });
      await this.reconcileManualRunState(run, runItems);
    }

    const after = snapshotTestRunItem(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      const projectId = item.testCase?.projectId ?? 0;
      this.auditLog?.log('TestRunItem', saved.id, projectId, 'updated', actor, { before, after, changes });
    }
    return {
      item: saved,
      run: {
        id: run?.id ?? saved.testRunId,
        status: run?.status ?? 'not_started',
        startedAt: run?.startedAt ?? null,
        finishedAt: run?.finishedAt ?? null,
        summary: this.computeExecutionSummary(runItems.length ? runItems : [saved]),
      },
    };
  }

  private computeExecutionSummary(items: TestRunItem[]): TestRunExecutionSummary {
    const byExecutionStatus: Record<string, number> = {};
    let total = 0;
    for (const item of items) {
      const expanded = countExpandedScenarios(extractRawContent(item.snapshotSteps));
      const contribution = expanded > 0 ? expanded : 1;
      total += contribution;
      if (expanded > 1) {
        // Scenario Outline: each Examples row is its own scenario. Derive the
        // row status from `outlineExecutionStatuses` first, then fall back to
        // the per-step `stepStatuses` for that row, then to the parent
        // `executionStatus` (list-view legacy fallback).
        for (let i = 0; i < expanded; i++) {
          const status = deriveRowStatusFromItem(item, i);
          byExecutionStatus[status] = (byExecutionStatus[status] ?? 0) + 1;
        }
      } else {
        byExecutionStatus[item.executionStatus] =
          (byExecutionStatus[item.executionStatus] ?? 0) + contribution;
      }
    }
    const executed = total - (byExecutionStatus.not_executed ?? 0);
    return { total, executed, byExecutionStatus };
  }

  private deriveManualRunStatus(items: TestRunItem[]): TestRun['status'] {
    if (!items.length) return 'not_started';
    const notExecutedCount = items.filter((entry) => entry.executionStatus === 'not_executed').length;
    if (notExecutedCount === items.length) return 'not_started';
    if (notExecutedCount === 0) return 'completed';
    return 'in_progress';
  }

  private async reconcileManualRunState(run: TestRun, items: TestRunItem[]): Promise<void> {
    if (run.executionMode !== 'manual') return;

    const nextStatus = this.deriveManualRunStatus(items);
    const now = new Date();
    const beforeStatus = run.status;
    const beforeStartedAt = run.startedAt;
    const beforeFinishedAt = run.finishedAt;

    if (nextStatus === 'not_started') {
      run.startedAt = null;
      run.finishedAt = null;
    } else if (nextStatus === 'in_progress') {
      run.startedAt = run.startedAt ?? now;
      run.finishedAt = null;
    } else if (nextStatus === 'completed') {
      run.startedAt = run.startedAt ?? now;
      run.finishedAt = now;
    }

    if (run.status !== nextStatus) {
      run.status = nextStatus;
    }

    const runChanged =
      run.status !== beforeStatus ||
      run.startedAt?.getTime() !== beforeStartedAt?.getTime() ||
      run.finishedAt?.getTime() !== beforeFinishedAt?.getTime();

    if (runChanged) {
      await this.runRepo.save(run);
    }
  }

  private assertIngestAuth(authorizationHeader?: string, apiKeyAuth?: boolean): void {
    if (apiKeyAuth) return;
    const expected = this.config.get<string>('GITHUB_INGEST_BEARER_TOKEN');
    if (!expected) {
      throw new ServiceUnavailableException('GITHUB_INGEST_BEARER_TOKEN is not configured');
    }
    const token = authorizationHeader?.startsWith('Bearer ')
      ? authorizationHeader.slice('Bearer '.length).trim()
      : '';
    if (!token || token !== expected) {
      throw new BadRequestException('Invalid ingest bearer token');
    }
  }

  private async publishGithubCheck(
    run: TestRun,
    summary: TestRunExecutionSummary,
    conclusion: 'success' | 'failure',
  ): Promise<void> {
    if (!run?.commit) {
      return;
    }
    const project = await this.projectRepo.findOne({ where: { id: run.projectId } });
    if (!project?.githubRepoOwner) {
      return;
    }
    const workflow = run.testSuiteWorkflowId
      ? await this.workflowRepo.findOne({ where: { id: run.testSuiteWorkflowId } })
      : null;
    const repoName = workflow?.githubRepoName;
    if (!repoName) {
      return;
    }

    if (!run.githubActorUserId) {
      return;
    }
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(run.githubActorUserId);
    } catch {
      return;
    }
    if (!githubToken) {
      return;
    }

    const check = await this.createOrUpdateGithubCheck(
      {
        owner: project.githubRepoOwner,
        repo: repoName,
        token: githubToken,
        headSha: run.commit,
      },
      {
        status: 'completed',
        conclusion,
        completedAt: new Date().toISOString(),
        detailsUrl: run.githubWorkflowUrl ?? undefined,
        outputTitle: `Testsaurus Run #${run.id}`,
        outputSummary: `Executed ${summary.executed}/${summary.total}. Passed: ${summary.byExecutionStatus.passed ?? 0}, Failed: ${summary.byExecutionStatus.failed ?? 0}, Errors: ${summary.byExecutionStatus.error ?? 0}, Skipped: ${summary.byExecutionStatus.skipped ?? 0}`,
      },
      run.githubCheckRunId ?? undefined,
    );
    if (check?.id) {
      run.githubCheckRunId = String(check.id);
    }
  }

  private async createOrUpdateGithubCheck(
    target: { owner: string; repo: string; token: string; headSha: string },
    state: {
      status: 'in_progress' | 'completed';
      conclusion?: 'success' | 'failure';
      completedAt?: string;
      detailsUrl?: string;
      outputTitle: string;
      outputSummary: string;
    },
    existingCheckRunId?: string,
  ): Promise<{ id?: number } | null> {
    const method = existingCheckRunId ? 'PATCH' : 'POST';
    const url = existingCheckRunId
      ? `https://api.github.com/repos/${target.owner}/${target.repo}/check-runs/${existingCheckRunId}`
      : `https://api.github.com/repos/${target.owner}/${target.repo}/check-runs`;
    const payload = existingCheckRunId
      ? {
          name: 'Testsaurus',
          status: state.status,
          conclusion: state.conclusion,
          completed_at: state.completedAt,
          details_url: state.detailsUrl,
          output: {
            title: state.outputTitle,
            summary: state.outputSummary,
          },
        }
      : {
          name: 'Testsaurus',
          head_sha: target.headSha,
          status: state.status,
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

  private normalizeWorkflowPath(path: string): string {
    const value = path.trim().replace(/^\/+/, '');
    if (!value) return '';
    if (value.startsWith('.github/workflows/')) return value;
    return `.github/workflows/${value}`;
  }

  private async findLatestGithubRun(
    owner: string,
    repo: string,
    workflowPath: string,
    branch: string,
    token: string,
  ): Promise<{ id: number; html_url?: string } | null> {
    const res = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowPath)}/runs?event=workflow_dispatch&branch=${encodeURIComponent(branch)}&per_page=5`,
      { headers: this.githubService.headers(token) },
    );
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { workflow_runs?: Array<{ id: number; html_url?: string }> };
    const first = data.workflow_runs?.[0];
    return first ? { id: first.id, html_url: first.html_url } : null;
  }

  async uploadArtifact(
    itemId: number,
    file: Express.Multer.File,
    key: string,
    stepIndex: number | null = null,
  ): Promise<TestRunArtifact> {
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    this.logger.log(
      `Uploading artifact itemId=${itemId} key="${key}" originalName="${file.originalname}" size=${file.size} mimeType="${file.mimetype}" stepIndex=${stepIndex ?? 'null'}`,
    );
    await this.storage.upload(file.buffer, key, file.mimetype);

    const artifact = this.artifactRepo.create({
      testRunItemId: itemId,
      originalName: file.originalname,
      storedName: key,
      mimeType: file.mimetype,
      size: file.size,
      stepIndex,
    });
    const saved = await this.artifactRepo.save(artifact);
    this.logger.log(
      `Saved artifact row artifactId=${saved.id} itemId=${itemId} key="${saved.storedName}"`,
    );
    return saved;
  }

  async postJiraComment(itemId: number, dto: PostJiraCommentDto, actorId: number): Promise<TestRunItem> {
    const jiraCreds = await this.usersService?.resolveJiraCredentials(actorId);
    if (!jiraCreds?.token) {
      throw new BadRequestException('JIRA Personal Access Token not configured. Set it in Settings → Integrations.');
    }

    const baseUrl = jiraCreds.baseUrl || this.jira?.systemBaseUrl;
    if (!baseUrl) {
      throw new BadRequestException('JIRA base URL not configured. Set it in Settings → Integrations.');
    }

    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'testCase', 'testCase.folder', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const creds = { token: jiraCreds.token, baseUrl, userEmail: jiraCreds.userEmail };

    // Upload artifacts to Jira and collect links
    const jiraAttachments: JiraCommentAttachment[] = [];
    for (const artifact of item.artifacts ?? []) {
      try {
        const { buffer, contentType } = await this.storage.getObjectBuffer(artifact.storedName);
        const uploaded = await this.jira!.uploadAttachment(dto.ticketId, artifact.originalName, buffer, contentType, creds);
        jiraAttachments.push({
          id: uploaded.id,
          filename: uploaded.filename,
          url: uploaded.url,
          mimeType: artifact.mimeType || contentType,
          stepIndex: artifact.stepIndex,
          thumbnailUrl: uploaded.thumbnailUrl ?? null,
        });
      } catch (err: any) {
        // Log but don't block comment posting if an attachment upload fails
        console.warn(`Failed to upload artifact "${artifact.originalName}" to Jira: ${err.message}`);
      }
    }

    const isCloud = baseUrl.includes('.atlassian.net');
    const commentBody = isCloud
      ? this.jira!.buildAdfComment(item, jiraAttachments, dto.commentBody)
      : this.jira!.buildTextComment(item, jiraAttachments, dto.commentBody);

    const { commentId } = await this.jira!.postComment(dto.ticketId, commentBody, creds);

    item.jiraTicketId = dto.ticketId;
    item.jiraCommentId = commentId;
    item.jiraPostedAt = new Date();

    return this.itemRepo.save(item);
  }

  async deleteArtifact(id: number): Promise<void> {
    const artifact = await this.artifactRepo.findOne({ where: { id } });
    if (!artifact) throw new NotFoundException(`Artifact #${id} not found`);
    await this.storage.delete(artifact.storedName);
    await this.artifactRepo.remove(artifact);
  }

  async addItems(testRunId: number, testCaseIds: number[], actor: AuditActor = { id: null, sub: null }): Promise<TestRunItem[]> {
    if (!testCaseIds || testCaseIds.length === 0) {
      throw new BadRequestException('At least one test case must be provided');
    }
    const run = await this.findOne(testRunId);
    
    // Check if test cases exist and belong to the same project
    const testCases = await this.testCaseRepo.findByIds(testCaseIds);
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = testCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }
    const wrongProject = testCases.filter((tc) => tc.projectId !== run.projectId);
    if (wrongProject.length) {
      throw new BadRequestException('All test cases must belong to the same project as the test run');
    }

    // Check for existing items to avoid duplicates
    const existingItems = run.items.map((item) => item.testCaseId);
    const existingSet = new Set(existingItems);
    const newTestCases = testCases.filter((tc) => !existingSet.has(tc.id));

    if (newTestCases.length === 0) {
      return run.items; // All test cases are already in the run
    }

    const newItems = newTestCases.map((tc) =>
      this.itemRepo.create({
        testRunId: run.id,
        testCaseId: tc.id,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
        outlineExecutionStatuses: null,
      }),
    );
    const savedItems = await this.itemRepo.save(newItems);
    const allRunItems = await this.itemRepo.find({ where: { testRunId: run.id } });
    await this.reconcileManualRunState(run, allRunItems);
    
    // Log audit
    const addedIds = newTestCases.map(tc => tc.id);
    this.auditLog?.log('TestRun', run.id, run.projectId, 'updated', actor, { 
      action: 'add_items',
      addedTestCaseIds: addedIds,
    });

    const refreshedItemIds = savedItems.map((i) => i.id);
    const refreshedItems = await this.itemRepo.find({
      where: { id: In(refreshedItemIds) },
      relations: ['testCase', 'testCase.folder', 'testCase.folder.parent', 'testCase.folder.parent.parent', 'artifacts'],
    });

    return refreshedItems;
  }

  async removeItem(itemId: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const { testRunId, testCaseId } = item;
    const projectId = item.testRun.projectId;

    for (const artifact of item.artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.itemRepo.remove(item);
    const remainingItems = await this.itemRepo.find({ where: { testRunId } });
    await this.reconcileManualRunState(item.testRun, remainingItems);

    this.auditLog?.log('TestRun', testRunId, projectId, 'updated', actor, { 
      action: 'remove_item',
      removedTestCaseId: testCaseId,
    });
  }

  async backfillSnapshotStepsList(): Promise<{ processed: number; skipped: number }> {
    const items = await this.itemRepo.find({
      where: { snapshotStepsList: null },
    });

    let processed = 0;
    let skipped = 0;

    for (const item of items) {
      const rawContent = extractRawContent(item.snapshotSteps);
      if (!rawContent) {
        skipped++;
        continue;
      }

      const steps = parseStepsWithTables(rawContent);
      if (steps.length === 0) {
        skipped++;
        continue;
      }

      item.snapshotStepsList = steps;
      await this.itemRepo.save(item);
      processed++;
    }

    return { processed, skipped };
  }
}
