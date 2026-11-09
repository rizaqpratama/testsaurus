import { createHash } from 'crypto';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Optional,
  Inject,
  Logger,
  forwardRef,
} from '@nestjs/common';
import * as JSZip from 'jszip';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, FindOptionsWhere, In, IsNull, Not, Repository, Between, ILike, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { TestRun } from './test-run.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRunArtifact } from './test-run-artifact.entity';
import { TestRunSnapshot } from './test-run-snapshot.entity';
import { TestRunIngest } from './test-run-ingest.entity';
import { TestCase } from '../test-cases/test-case.entity';
import { TestSuite } from '../test-suites/test-suite.entity';
import { TestSuiteWorkflow } from '../test-suites/test-suite-workflow.entity';
import { Project } from '../projects/project.entity';
import { Tag } from '../tags/tag.entity';
import { CreateTestRunDto } from './dto/create-test-run.dto';
import { UpdateTestRunDto } from './dto/update-test-run.dto';
import { UpdateTestRunItemDto } from './dto/update-test-run-item.dto';
import { StorageService } from '../storage/storage.service';
import { QA_REPORTS_STORAGE } from '../storage/storage.tokens';
import { TestRunReportsService } from '../test-run-reports/test-run-reports.service';
import { AuditLogService, AuditActor, computeDiff } from '../audit-log/audit-log.service';
import { JiraCommentAttachment, JiraService } from '../jira/jira.service';
import { UsersService } from '../users/users.service';
import { GithubService } from '../github/github.service';
import { PostJiraCommentDto } from './dto/post-jira-comment.dto';
import { v4 as uuidv4 } from 'uuid';
import { IngestTestResultDto, IngestTestRunResultsDto } from './dto/ingest-test-run-results.dto';
import { QueryTestRunDto } from './dto/query-test-run.dto';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunAutomationConfig } from './test-run-automation-config.entity';
import { TestRunConfiguredTestCase } from './test-run-configured-test-case.entity';
import { UpdateTestRunAutomationConfigurationDto } from './dto/update-test-run-automation-configuration.dto';
import { expandScenarioOutline, parseStepsWithTables, extractRawContent, validateTestCaseGherkinContent, ScenarioOutlineExpansionError } from '../common/gherkin.utils';
import { XMLParser } from 'fast-xml-parser';
import { DEFAULT_GITHUB_BRANCH, ExecutionStatus, ExecutionPlanSummary, JobPlanDocument, JOB_PLAN_TESTSAURUS_REFS_KEY, TestRunAutomationConfiguration, TestRunExecutionTrigger, applyCompiledRefsToDocument, buildExecutionPlanSummary, buildStepEvidenceKey, compileLayoutRefsForJob, executionLayoutToJobPlanDocument, executionOccupiesGithubBuildSlot, finalizeExecutionLayoutForSave, isActiveGithubBuildStatus, normalizeStepEvidenceName, readPlanAutomationMode, resolveJobPlanBranch, validateExecutionLayoutAgainstSelection, type ExecutionLayout, type PlanDispatchExecutableRef, type PlanDispatchOutlineSource, type StepStatus, type TestRunIngestDiagnostics } from '@testsaurus/shared';
import { assertAllowedArtifactUpload, canonicalArtifactMimeType } from './artifact-file-types';
import { canonicalArtifactStorageKey } from './artifact-storage-key';
import { buildTestRunItemBlueprint } from './test-run-item.factory';
import {
  InvalidTestCaseReferenceError,
  normalizeSourceRefId,
  normalizeTcRefId,
  parseTcRefId,
  parseOutlineRowRef,
  buildRowTcRefId,
} from './test-run-reference';
import { notificationDurationMs } from './notification-duration';
import { TestRunNotificationService } from './test-run-notification.service';
import { parseJobPlanDispatchYaml, parseJobPlanYaml, serializeJobPlanDispatchYaml } from '../project-job-plans/job-plan.serializer';
import {
  collectDuplicateTcRefIds,
  collectRowTcRefIdCounts,
  matchIngestResult,
  tryNormalizeTcRefId,
} from './test-run-ingest-match';

type NormalizedIngestResult = {
  tcRefId?: string;
  testCaseId?: number;
  title?: string;
  status: 'passed' | 'failed' | 'skipped' | 'error' | 'other';
  durationMs?: number;
  errorLog?: string;
  errorStack?: string;
  allureSteps?: AllureStepEvidence[];
  outlineParameters?: string[];
  outlineParameterValues?: Record<string, string>;
};

type AllureStepEvidence = {
  name: string;
  status: string;
  message?: string;
  trace?: string;
  path: string[];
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
  execution?: {
    id: number;
    executionIndex: number;
    status: TestRun['status'];
    startedAt: Date | null;
    finishedAt: Date | null;
    summary: TestRunExecutionSummary;
  };
};

type ItemUpdateAuthContext = {
  isApiKey: boolean;
};

const JWT_ITEM_UPDATE_CONTEXT: ItemUpdateAuthContext = { isApiKey: false };

const TERMINAL_OUTLINE_STATUSES = new Set<ExecutionStatus>([
  'passed', 'failed', 'skipped', 'error', 'other', 'completed',
]);

export function deriveOutlineParentStatus(children: TestRunItem[]): ExecutionStatus {
  if (!children.length || children.every((child) => child.executionStatus === 'not_executed')) {
    return 'not_executed';
  }
  if (children.some((child) => child.executionStatus === 'in_progress')) return 'in_progress';
  const hasUntouched = children.some((child) => child.executionStatus === 'not_executed');
  if (hasUntouched) return 'in_progress';
  const statuses = new Set(children.map((child) => child.executionStatus));
  if (statuses.size === 1) {
    const status = children[0].executionStatus;
    return TERMINAL_OUTLINE_STATUSES.has(status) ? status : 'in_progress';
  }
  return 'completed';
}

export function countExecutableScenarios(testCases: Array<Pick<TestCase, 'content'>>): number {
  return testCases.reduce((total, testCase) => {
    const expanded = expandScenarioOutline(testCase.content ?? '');
    return total + (expanded ? expanded.rows.length : 1);
  }, 0);
}

// A workflow run is rarely listed the instant the dispatch returns, so the
// correlation retries instead of giving up after one look.
const GITHUB_CORRELATION_ATTEMPTS = 8;
const GITHUB_RUN_LIST_PAGE_SIZE = 100;
const GITHUB_RUN_LIST_MAX_PAGES = 3;
const GITHUB_CORRELATION_DELAY_MS = 2_000;
const TEST_CASE_SNAPSHOT_RELATIONS = [
  'tags',
  'folder',
  'folder.parent',
  'folder.parent.parent',
  'folder.parent.parent.parent',
];

type GithubDispatchContext = {
  suiteId: number;
  githubToken: string;
  repoOwner: string;
  repoName: string;
  branch: string;
  commit: string | null;
  workflowPath: string;
  workflowId: number | null;
  workflowName: string | null;
  configurationVersion: number | null;
  testCaseIds: number[];
  testCaseRefs: string[];
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>;
  jobPlanKey: string | null;
  jobPlanYaml: string | null;
  executionId?: number;
};

type PreparedAutomatedIngest = {
  existingRun?: TestRun;
  run?: TestRun;
  execution?: TestRunExecution;
  idempotencyKey?: string;
  summary?: TestRunExecutionSummary;
  unmatchedTitles?: string[];
  driftedRefs?: string[];
  /** Failed/error results that clearly occurred but could not be attributed to an item (drift); keeps execution/check outcomes red without fabricating item statuses. */
  driftedFailureCount?: number;
  unresolvedDrift?: boolean;
  diagnostics?: TestRunIngestDiagnostics;
  allureEmbeddedMap?: Map<string, string[]>;
  ingestId?: number;
  githubRunAttempt?: number;
  sourceDigest?: string | null;
  githubRunId?: string | null;
  rawArtifactKey?: string | null;
  /** Items that received a matched automated result in this ingest (CI attachments are replaced for these). */
  matchedItemIds?: number[];
};

type FinalizedAutomatedIngest = {
  run: TestRun;
  prepared: PreparedAutomatedIngest;
};

type AllureAttachmentTask = {
  tcRefId?: string;
  resolvedTcRefId?: string;
  testCaseId?: number;
  itemTitle: string;
  outlineParameters?: string[];
  outlineParameterValues?: Record<string, string>;
  stepPath?: string[];
  stepOccurrence?: number;
  stepOccurrenceCount?: number;
  source: string;
  displayName: string;
  mimeType: string;
};

type ParsedReportsZip = {
  junitResults: NormalizedIngestResult[];
  allureResults: NormalizedIngestResult[];
  allureTasks: AllureAttachmentTask[];
  zipByBasename: Map<string, ZipFileEntry>;
};

function allureStepStatus(status: string): 'passed' | 'failed' | 'skipped' | 'error' | null {
  switch (status.toLowerCase()) {
    case 'passed': return 'passed';
    case 'failed':
    case 'broken': return 'failed'; // Allure uses broken for an execution error; it is still a failing step.
    case 'skipped': return 'skipped';
    case 'unknown': return 'error'; // Unknown is visible as an error and never presented as success.
    default: return null;
  }
}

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
    snapshotStepsList: item.snapshotStepsList ?? null,
    parentOutlineId: item.parentOutlineId ?? null,
    outlineIdx: item.outlineIdx ?? null,
    tcRefId: item.tcRefId ?? null,
  };
}

function getSnapshotBackground(testCase: TestCase): string | null {
  let folder = testCase.folder;
  while (folder) {
    if (typeof folder.background === 'string' && folder.background.trim()) return folder.background;
    folder = folder.parent;
  }
  return null;
}

function isStepStatusRecord(value: unknown): value is { index: number; status: string } {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { index?: unknown; status?: unknown };
  if (typeof candidate.index !== 'number' || !Number.isFinite(candidate.index)) return false;
  if (typeof candidate.status !== 'string') return false;
  return true;
}

/**
 * Fields on UpdateTestRunItemDto that carry a test result. These are owned by
 * the pipeline on automated runs; everything else on the DTO is human triage
 * metadata and stays editable regardless of execution mode.
 */
const RESULT_FIELDS = [
  'executionStatus',
  'stepStatuses',
] as const satisfies readonly (keyof UpdateTestRunItemDto)[];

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
    @InjectRepository(TestRunExecution)
    private readonly executionRepo: Repository<TestRunExecution>,
    @InjectRepository(TestRunAutomationConfig)
    private readonly automationConfigRepo: Repository<TestRunAutomationConfig>,
    @InjectRepository(TestRunConfiguredTestCase)
    private readonly configuredTestCaseRepo: Repository<TestRunConfiguredTestCase>,
    @InjectRepository(TestCase)
    private readonly testCaseRepo: Repository<TestCase>,
    @InjectRepository(TestSuite)
    private readonly testSuiteRepo: Repository<TestSuite>,
    @InjectRepository(TestSuiteWorkflow)
    private readonly workflowRepo: Repository<TestSuiteWorkflow>,
    @InjectRepository(Project)
    private readonly projectRepo: Repository<Project>,
    private readonly storage: StorageService,
    private readonly githubService: GithubService,
    private readonly dataSource: DataSource,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly jira?: JiraService,
    @Optional() private readonly usersService?: UsersService,
    @Optional() @Inject(QA_REPORTS_STORAGE) private readonly qaReportsStorage?: StorageService,
    @Optional() @Inject(forwardRef(() => TestRunReportsService)) private readonly testRunReports?: TestRunReportsService,
    @Optional() private readonly testRunNotificationService?: TestRunNotificationService,
  ) {}

  /**
   * Resolves the execution a call targets: the given one (validated to belong
   * to the run) or the run's current execution.
   */
  private async getExecutionOrCurrent(run: TestRun, executionId?: number): Promise<TestRunExecution> {
    const targetId = executionId ?? run.currentExecutionId;
    if (!targetId) {
      throw new NotFoundException(`Test run #${run.id} has no executions`);
    }
    const execution = await this.executionRepo.findOne({
      where: { id: targetId, testRunId: run.id },
    });
    if (!execution) {
      throw new NotFoundException(`Execution #${targetId} not found for test run #${run.id}`);
    }
    await this.attachExecutionPlan(execution, run.projectId);
    return execution;
  }


  private isDispatchJobPlanYaml(yaml: string): boolean {
    return /NV_QA_TESTSAURUS_PLAN:\s*["']?1["']?/.test(yaml);
  }

  private buildExecutionPlanFromSnapshot(
    yaml: string | null,
    key: string | null,
    branch: string | null,
    storedDocument?: JobPlanDocument | null,
    tagNameById?: Record<number, string>,
  ): ExecutionPlanSummary | null {
    if (!yaml?.trim() || !key?.trim() || !branch?.trim()) return null;
    try {
      const parsedYaml = this.isDispatchJobPlanYaml(yaml) ? parseJobPlanDispatchYaml(yaml, key) : parseJobPlanYaml(yaml, key);
      const document = storedDocument ?? parsedYaml;
      const compiledRefsByJobName: Record<string, string> = {};
      const branchEntry = resolveJobPlanBranch(parsedYaml, branch);
      if (branchEntry) {
        for (const job of branchEntry.jobs) {
          const refs = job.env.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_REFS_KEY)?.value ?? null;
          if (refs != null) compiledRefsByJobName[job.name.trim()] = refs;
        }
      }
      return buildExecutionPlanSummary({
        document,
        planKey: key,
        branch,
        phased: this.isDispatchJobPlanYaml(yaml),
        tagNameById,
        compiledRefsByJobName,
      });
    } catch {
      return null;
    }
  }

  private async enrichExecutionPlan(
    execution: TestRunExecution,
    projectId: number,
  ): Promise<ExecutionPlanSummary | null> {
    if (!execution.jobPlanYaml?.trim() || !execution.jobPlanKey?.trim() || !execution.branch?.trim()) {
      return null;
    }

    const tags = await this.dataSource.getRepository(Tag).find({
      where: { projectId },
      select: ['id', 'name'],
    });
    const tagNameById = Object.fromEntries(tags.map((tag) => [tag.id, tag.name]));
    return this.buildExecutionPlanFromSnapshot(
      execution.jobPlanYaml,
      execution.jobPlanKey,
      execution.branch,
      undefined,
      tagNameById,
    );
  }

  private async attachExecutionPlan(execution: TestRunExecution, projectId: number): Promise<void> {
    execution.executionPlan = await this.enrichExecutionPlan(execution, projectId);
  }

  private snapshotTagIds(item: TestRunItem): number[] {
    if (!Array.isArray(item.snapshotTags)) return [];
    return (item.snapshotTags as { id?: unknown }[])
      .map((tag) => Number(tag.id))
      .filter((tagId) => Number.isInteger(tagId) && tagId > 0);
  }

  private buildPlanDispatchExecutables(items: TestRunItem[]): PlanDispatchExecutableRef[] {
    const tagIdsByCase = new Map<number, number[]>();
    for (const item of items) {
      if (!tagIdsByCase.has(item.testCaseId)) {
        tagIdsByCase.set(item.testCaseId, this.snapshotTagIds(item));
      }
    }
    return items
      .filter((item) =>
        item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
      )
      .map((item) => ({
        testCaseId: item.testCaseId,
        tcRefId: item.tcRefId,
        tagIds: tagIdsByCase.get(item.testCaseId) ?? [],
      }));
  }

  private buildPlanDispatchOutlineSources(items: TestRunItem[]): PlanDispatchOutlineSource[] {
    const sources: PlanDispatchOutlineSource[] = [];
    for (const item of items) {
      if (item.parentOutlineId != null) continue;
      if (!/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps))) continue;
      sources.push({
        testCaseId: item.testCaseId,
        rowCount: this.sourceOutlineRows(item).rows.length,
      });
    }
    return sources;
  }

  private compileExecutionLayoutDispatchYaml(
    layout: ExecutionLayout,
    branch: string,
    projectId: number,
    items: TestRunItem[],
  ): string {
    // A job emptied by test case deletion compiles to an empty ref list, which the
    // CI side would read as "run everything". Drop such jobs instead, and refuse
    // to dispatch at all when nothing is left.
    const dispatchableJobs = layout.jobs.filter((job) => job.assignments.length > 0);
    const emptiedJobs = layout.jobs.filter((job) => job.assignments.length === 0).map((job) => job.name);
    if (!dispatchableJobs.length) {
      throw new BadRequestException(
        `No job has any test case assigned (${emptiedJobs.join(', ') || 'no jobs'}). Assign test cases to a job before dispatching.`,
      );
    }
    if (emptiedJobs.length) {
      this.logger.warn(`Dispatching without empty job(s): ${emptiedJobs.join(', ')}`);
    }
    const usedPhaseIds = new Set(dispatchableJobs.map((job) => job.phaseId));
    const finalized = finalizeExecutionLayoutForSave(
      {
        ...layout,
        jobs: dispatchableJobs,
        phases: layout.phases?.filter((phase) => usedPhaseIds.has(phase.id)),
      },
      String(projectId),
      readPlanAutomationMode(layout.planEnv),
    );
    const document = executionLayoutToJobPlanDocument(finalized, String(projectId), branch);
    document.env.push({ key: 'NV_QA_TESTSAURUS_PHASE_ORDER', value: JSON.stringify([...new Set(document.branches[0].jobs.map((job) => job.phase))]) });
    const branchEntry = resolveJobPlanBranch(document, branch);
    if (!branchEntry) return serializeJobPlanDispatchYaml(finalized.planKey, document);

    const executables = this.buildPlanDispatchExecutables(items);
    const outlineSources = this.buildPlanDispatchOutlineSources(items);
    const refsByJobName: Record<string, string> = {};
    for (const job of finalized.jobs) {
      const refs = compileLayoutRefsForJob(job.assignments, executables, outlineSources);
      if (!refs) {
        throw new BadRequestException(
          `Job "${job.name}" has assignments that match no scenario in this build, so it would run every test. Update the job's assignments.`,
        );
      }
      refsByJobName[job.name.trim()] = refs;
    }

    const compiled = applyCompiledRefsToDocument(document, branchEntry.branchName, refsByJobName);
    return serializeJobPlanDispatchYaml(finalized.planKey, compiled, { requireJobTags: false });
  }

  private validateExecutionLayoutForSave(
    layout: ExecutionLayout,
    projectId: number,
    testCases: TestCase[],
    testCaseIds: number[],
    outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
  ): ExecutionLayout {
    const outlineRowCountByCase: Record<number, number> = {};
    for (const testCase of testCases) {
      const expanded = expandScenarioOutline(testCase.content ?? '');
      if (expanded?.rows.length) outlineRowCountByCase[testCase.id] = expanded.rows.length;
    }
    const issues = validateExecutionLayoutAgainstSelection({
      layout,
      testCaseIds,
      outlineSelections,
      outlineRowCountByCase,
    });
    if (issues.length) {
      throw new BadRequestException(issues.map((issue) => issue.message).join(' '));
    }
    return finalizeExecutionLayoutForSave(
      layout,
      String(projectId),
      readPlanAutomationMode(layout.planEnv),
    );
  }

  /**
   * The run-level status/timestamps/integration columns mirror the CURRENT
   * execution (list pages, filters and archival policies read them). Copies the
   * execution's state onto the run iff it is the current one.
   */
  private mirrorCurrentExecutionToRun(run: TestRun, execution: TestRunExecution): boolean {
    if (execution.id !== run.currentExecutionId) return false;
    run.status = execution.status;
    run.branch = execution.branch;
    run.commit = execution.commit;
    run.githubRunId = execution.githubRunId;
    run.githubWorkflowUrl = execution.githubWorkflowUrl;
    run.githubCheckRunId = execution.githubCheckRunId;
    run.githubActorUserId = execution.githubActorUserId;
    run.callbackReceivedAt = execution.callbackReceivedAt;
    run.startedAt = execution.startedAt;
    run.finishedAt = execution.finishedAt;
    return true;
  }

  /**
   * Mirrors onto the run AND persists it.
   *
   * Writes the mirrored columns directly instead of saving the run entity: the
   * runs handed around here are hydrated by findOne() (items, currentExecution,
   * suite relations), and persisting that whole graph is both needless and
   * fragile — a failure there used to abort the dispatch after the execution had
   * already been created, leaving the run stuck on its pre-dispatch status.
   */
  private async persistCurrentExecutionMirror(
    run: TestRun,
    execution: TestRunExecution,
  ): Promise<boolean> {
    if (!this.mirrorCurrentExecutionToRun(run, execution)) return false;
    await this.runRepo.update(run.id, {
      status: run.status,
      branch: run.branch,
      commit: run.commit,
      githubRunId: run.githubRunId,
      githubWorkflowUrl: run.githubWorkflowUrl,
      githubCheckRunId: run.githubCheckRunId,
      githubActorUserId: run.githubActorUserId,
      callbackReceivedAt: run.callbackReceivedAt,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
    });
    return true;
  }

  private async loadExecutionItems(executionId: number): Promise<TestRunItem[]> {
    const items = await this.itemRepo.find({
      where: { testRunExecutionId: executionId },
      relations: [
        'testCase',
        'testCase.folder',
        'testCase.folder.parent',
        'testCase.folder.parent.parent',
        'artifacts',
      ],
      withDeleted: true,
      order: { id: 'ASC' },
    });
    const execution = await this.executionRepo.findOne({ where: { id: executionId }, select: ['id', 'acceptedIngestId'] });
    const acceptedIngestId = execution?.acceptedIngestId ?? null;
    for (const item of items) {
      item.artifacts = (item.artifacts ?? []).filter((artifact) =>
        acceptedIngestId == null
          ? artifact.testRunIngestId == null
          : artifact.testRunIngestId === acceptedIngestId || artifact.testRunIngestId == null,
      );
    }
    return items;
  }

  private assertDraftExecution(execution: TestRunExecution): void {
    if (!this.isUntriggeredExecution(execution)) {
      throw new ConflictException('Execution membership is frozen after dispatch');
    }
  }

  private sourceOutlineRows(parent: TestRunItem): NonNullable<ReturnType<typeof expandScenarioOutline>> {
    const rawContent = extractRawContent(parent.snapshotSteps);
    const expanded = expandScenarioOutline(rawContent);
    if (!expanded) {
      throw new BadRequestException('The selected item is not a Scenario Outline parent');
    }
    return expanded;
  }

  async addOutlineExecutionItem(
    runId: number,
    executionId: number,
    rowRef: string,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<{ itemId: number }> {
    const parsed = parseOutlineRowRef(rowRef);
    const result = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.assertDraftExecution(execution);

      const items = await em.find(TestRunItem, {
        where: { testRunExecutionId: executionId, testRunId: runId },
        order: { id: 'ASC' },
      });
      const snapshots = await em.find(TestRunSnapshot, {
        where: { testRunId: runId, testRunExecutionId: executionId },
        order: { id: 'ASC' },
      });
      const matchingSnapshots = snapshots.filter(
        (snapshot) => normalizeSourceRefId(snapshot.snapshotRefId) === parsed.refId,
      );
      if (matchingSnapshots.length === 0) {
        throw new NotFoundException(`Outline ${parsed.refId} not found in execution #${executionId}`);
      }
      if (matchingSnapshots.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} is ambiguous in execution #${executionId}`);
      }
      const snapshot = matchingSnapshots[0];
      if (snapshot.testCaseId == null) {
        throw new BadRequestException(`Outline ${parsed.refId} has no source test case`);
      }

      const rawContent = extractRawContent(snapshot.snapshotSteps);
      const expanded = expandScenarioOutline(rawContent);
      if (!expanded) {
        throw new BadRequestException(`Test case ${parsed.refId} is not a Scenario Outline`);
      }
      const row = expanded.rows.find((candidate) => candidate.outlineIdx === parsed.outlineIdx);
      if (!row) throw new BadRequestException(`Examples row ${rowRef} is not present in the execution snapshot`);

      const outlineParents = items.filter(
        (item) => item.parentOutlineId == null && item.tcRefId == null && item.testRunSnapshotId === snapshot.id,
      );
      if (outlineParents.length > 1) {
        throw new ConflictException(`Outline ${parsed.refId} has multiple parents in execution #${executionId}`);
      }
      let matchingParent = outlineParents[0];
      if (!matchingParent) {
        matchingParent = await em.save(em.create(TestRunItem, {
          testRunId: runId,
          testRunExecutionId: executionId,
          testCaseId: snapshot.testCaseId,
          testRunSnapshotId: snapshot.id,
          snapshotTags: snapshot.snapshotTags,
          snapshotFolderId: snapshot.snapshotFolderId,
          snapshotBackground: snapshot.snapshotBackground ?? null,
          executionStatus: 'not_executed',
          assignedTo: null,
          notes: null,
          stepStatuses: null,
          parentOutlineId: null,
          outlineIdx: null,
          tcRefId: null,
          snapshotTitle: snapshot.snapshotTitle,
          snapshotSteps: { rawContent },
          snapshotStepsList: parseStepsWithTables(rawContent),
        }));
      }

      const childRef = buildRowTcRefId(parsed.refId, row.outlineIdx)!;
      const existing = items.find((item) => item.parentOutlineId === matchingParent.id && item.tcRefId === childRef);
      if (existing) return existing.id;

      const child = em.create(TestRunItem, {
        testRunId: runId,
        testRunExecutionId: executionId,
        testCaseId: matchingParent.testCaseId,
        testRunSnapshotId: matchingParent.testRunSnapshotId,
        snapshotTags: matchingParent.snapshotTags,
        snapshotFolderId: matchingParent.snapshotFolderId,
        snapshotBackground: matchingParent.snapshotBackground ?? null,
        executionStatus: 'not_executed',
        assignedTo: null,
        notes: null,
        stepStatuses: null,
        parentOutlineId: matchingParent.id,
        outlineIdx: row.outlineIdx,
        tcRefId: childRef,
        snapshotTitle: row.title,
        snapshotSteps: { rawContent: row.rawContent },
        snapshotStepsList: row.steps,
      });
      const saved = await em.save(child);
      return saved.id;
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_added',
      executionId,
      rowRef,
      itemId: result,
    });
    return { itemId: result };
  }

  async removeOutlineExecutionItem(
    runId: number,
    executionId: number,
    itemId: number,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode !== 'automated') {
        throw new BadRequestException('Outline row membership is only available for automated runs');
      }
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      this.assertDraftExecution(execution);
      const item = await em.findOne(TestRunItem, { where: { id: itemId, testRunId: runId, testRunExecutionId: executionId } });
      if (!item) throw new NotFoundException(`Execution item #${itemId} not found`);
      if (item.parentOutlineId == null || item.outlineIdx == null) {
        throw new BadRequestException('Only outline child items can be removed from execution membership');
      }
      await em.delete(TestRunItem, { id: itemId });
    });
    this.auditLog?.log('TestRun', runId, null, 'updated', actor, {
      action: 'outline_execution_item_removed',
      executionId,
      itemId,
    });
  }

  private async saveExpandedItems(
    testCases: TestCase[],
    snapshotsByCaseId: Map<number, TestRunSnapshot>,
    create: (data: any) => TestRunItem,
    saveOne: (data: TestRunItem) => Promise<TestRunItem>,
    saveMany: (data: TestRunItem[]) => Promise<TestRunItem[]>,
    testRunId: number,
    executionId: number,
    outlineSelections?: Map<number, Set<number>>,
  ): Promise<TestRunItem[]> {
    const saved: TestRunItem[] = [];
    for (const testCase of testCases) {
      const snapshot = snapshotsByCaseId.get(testCase.id);
      if (!snapshot) throw new BadRequestException(`Snapshot was not created for test case #${testCase.id}`);
      const blueprint = buildTestRunItemBlueprint(testRunId, executionId, testCase, snapshot);
      const parent = await saveOne(create(blueprint.parent));
      saved.push(parent);
      if (blueprint.children.length) {
        const selectedRows = outlineSelections?.get(testCase.id);
        const selectedChildren = selectedRows
          ? blueprint.children.filter((child) => selectedRows.has(child.outlineIdx as number))
          : blueprint.children;
        const children = selectedChildren.map((child) => create({ ...child, parentOutlineId: parent.id }));
        saved.push(...await saveMany(children));
      }
    }
    return saved;
  }

  private assertTestCasesRunnable(testCases: TestCase[]): void {
    let invalidCount = 0;
    for (const testCase of testCases) {
      try {
        validateTestCaseGherkinContent(testCase.content ?? '');
      } catch (error) {
        if (error instanceof ScenarioOutlineExpansionError) {
          invalidCount += 1;
          continue;
        }
        throw error;
      }
    }
    if (invalidCount === 0) return;

    const caseLabel = invalidCount === 1 ? 'test case' : 'test cases';
    const verb = invalidCount === 1 ? 'has' : 'have';
    throw new BadRequestException(
      `Cannot create test run: ${invalidCount} selected ${caseLabel} ${verb} invalid Gherkin. Fix them in Review Anomaly → Invalid Gherkin, then try again.`,
    );
  }

  private validateOutlineSelections(
    testCases: TestCase[],
    selections?: Array<{ testCaseId: number; rowIndexes: number[] }>,
  ): Map<number, Set<number>> | undefined {
    if (!selections) return undefined;
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const result = new Map<number, Set<number>>();
    for (const selection of selections) {
      if (result.has(selection.testCaseId)) {
        throw new BadRequestException(`Duplicate outline selection for test case #${selection.testCaseId}`);
      }
      const testCase = testCaseById.get(selection.testCaseId);
      if (!testCase) {
        throw new BadRequestException(`Outline selection test case #${selection.testCaseId} is not selected`);
      }
      let expanded;
      try {
        expanded = expandScenarioOutline(testCase.content ?? '');
      } catch (error) {
        if (error instanceof ScenarioOutlineExpansionError) {
          throw new BadRequestException(
            `Invalid Scenario Outline for test case #${selection.testCaseId}: ${error.message}`,
          );
        }
        throw error;
      }
      if (!expanded) {
        throw new BadRequestException(`Test case #${selection.testCaseId} is not a Scenario Outline`);
      }
      const indexes = new Set(selection.rowIndexes);
      if (indexes.size !== selection.rowIndexes.length) {
        throw new BadRequestException(`Duplicate Examples row index for test case #${selection.testCaseId}`);
      }
      const available = new Set(expanded.rows.map((row) => row.outlineIdx));
      const invalid = selection.rowIndexes.filter((index) => !available.has(index));
      if (invalid.length) {
        throw new BadRequestException(`Examples rows not found for test case #${selection.testCaseId}: ${invalid.join(', ')}`);
      }
      result.set(selection.testCaseId, indexes);
    }
    return result;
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

  private parseOptionalInt(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
    return undefined;
  }

  private readNamedXmlValue(node: Record<string, unknown>, name: string): string | undefined {
    const direct = node[name];
    if (typeof direct === 'string' && direct.trim()) return direct.trim();

    const properties = node.properties as Record<string, unknown> | undefined;
    for (const prop of this.asArray(properties?.property as Record<string, unknown> | Record<string, unknown>[] | undefined)) {
      if (prop?.name === name && typeof prop.value === 'string' && prop.value.trim()) {
        return prop.value.trim();
      }
    }
    return undefined;
  }

  private parseJunitXml(buffer: Buffer): NormalizedIngestResult[] {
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
    const withIdentityRows: NormalizedIngestResult[] = [];
    const titleOnlyAggregated = new Map<string, NormalizedIngestResult>();

    for (const suite of suiteRoots) {
      for (const testcase of this.asArray((suite as Record<string, unknown>).testcase as Record<string, unknown> | Record<string, unknown>[] | undefined)) {
        const node = testcase as Record<string, unknown>;
        const title = typeof node.name === 'string' ? this.normalizePytestName(node.name.trim()) : '';
        const tcRefId = this.readNamedXmlValue(node, 'tcRefId');
        if (!title && !tcRefId) continue;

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
          tcRefId,
          testCaseId: this.parseOptionalInt(this.readNamedXmlValue(node, 'testCaseId') ?? node.testCaseId),
          title: title || undefined,
          status,
          durationMs: this.parseJunitDurationMs(node.time),
          errorLog,
          errorStack,
        };

        if (tryNormalizeTcRefId(tcRefId)) {
          withIdentityRows.push(next);
          continue;
        }

        if (!title) {
          withIdentityRows.push(next);
          continue;
        }

        const aggregateKey = `title:${title.toLowerCase()}`;
        const existing = titleOnlyAggregated.get(aggregateKey);
        if (!existing) {
          titleOnlyAggregated.set(aggregateKey, next);
          continue;
        }

        const mergedStatus = this.pickWorseStatus(existing.status, next.status);
        titleOnlyAggregated.set(aggregateKey, {
          ...existing,
          ...next,
          tcRefId: existing.tcRefId ?? next.tcRefId,
          testCaseId: existing.testCaseId ?? next.testCaseId,
          status: mergedStatus,
          durationMs: next.durationMs ?? existing.durationMs,
          errorLog: next.errorLog ?? existing.errorLog,
          errorStack: next.errorStack ?? existing.errorStack,
        });
      }
    }

    const results = [...withIdentityRows, ...titleOnlyAggregated.values()];
    if (!results.length) {
      throw new BadRequestException('JUnit XML file contains no test cases');
    }
    return results;
  }

  private extractAllureIdentity(data: Record<string, unknown>): { tcRefId?: string; testCaseId?: number } {
    let tcRefId: string | undefined;
    let testCaseId: number | undefined;
    const taggedRefs = new Set<string>();
    for (const entry of [
      ...this.asArray(data.labels as unknown),
      ...this.asArray(data.parameters as unknown),
    ]) {
      const item = entry as Record<string, unknown>;
      if (['tcRefId', 'testsaurus.ref'].includes(String(item?.name)) && typeof item.value === 'string' && item.value.trim()) {
        tcRefId = item.value.trim();
      }
      if (
        item?.name === 'tag' &&
        typeof item.value === 'string' &&
        /^(?:@)?[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d+(?:#\d+)?$/i.test(item.value.trim()) &&
        tryNormalizeTcRefId(item.value)
      ) {
        taggedRefs.add(item.value.trim());
      }
      if (item?.name === 'testCaseId') {
        testCaseId = this.parseOptionalInt(item.value) ?? testCaseId;
      }
    }
    if (!tcRefId && taggedRefs.size === 1) tcRefId = [...taggedRefs][0];
    return { tcRefId, testCaseId };
  }

  private parseAllureResults(jsonBuffers: Buffer[]): { results: NormalizedIngestResult[]; tasks: AllureAttachmentTask[] } {
    const tasks: AllureAttachmentTask[] = [];
    const results: NormalizedIngestResult[] = [];
    for (const buf of jsonBuffers) {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
      } catch {
        continue;
      }

      const itemTitle = typeof data.name === 'string' ? data.name.trim() : '';
      if (!itemTitle) continue;
      const identity = this.extractAllureIdentity(data);
      const outlineParameters = this.asArray(data.parameters as unknown)
        .map((value) => value as Record<string, unknown>)
        .filter((value) => !['nv_context', 'tcRefId', 'testsaurus.ref', 'testCaseId'].includes(String(value?.name)) && typeof value?.value === 'string')
        .map((value) => (value.value as string).trim())
        .filter((value) => value.length > 0 && value.length <= 200);
      const outlineParameterValues = Object.fromEntries(this.asArray(data.parameters as unknown)
        .map((value) => value as Record<string, unknown>)
        .filter((value) => typeof value?.name === 'string' && typeof value.value === 'string'
          && !['nv_context', 'tcRefId', 'testsaurus.ref', 'testCaseId'].includes(value.name))
        .map((value) => [value.name as string, value.value as string]));
      const outcome = typeof data.status === 'string' ? data.status : 'unknown';
      const result: NormalizedIngestResult = {
        ...identity,
        title: itemTitle,
        outlineParameters,
        outlineParameterValues,
        status: allureStepStatus(outcome) ?? 'other',
        durationMs: typeof data.start === 'number' && typeof data.stop === 'number' &&
          Number.isFinite(data.start) && Number.isFinite(data.stop) && data.stop >= data.start
          ? Math.round(data.stop - data.start) : undefined,
        errorLog: typeof data.statusDetails === 'object' && data.statusDetails && typeof (data.statusDetails as any).message === 'string'
          ? (data.statusDetails as any).message : undefined,
        errorStack: typeof data.statusDetails === 'object' && data.statusDetails && typeof (data.statusDetails as any).trace === 'string'
          ? (data.statusDetails as any).trace : undefined,
        allureSteps: [],
      };
      const occurrences = new Map<string, number>();
      const resultTaskOffset = tasks.length;

      const visit = (stepValue: unknown, parentPath: string[] = []) => {
        for (const stepValueEntry of this.asArray(stepValue)) {
          const step = stepValueEntry as Record<string, unknown>;
          if (!step || typeof step.name !== 'string' || !step.name.trim()) continue;
          const name = step.name.trim();
          const normalizedName = normalizeStepEvidenceName(name);
          const stepOccurrence = occurrences.get(normalizedName) ?? 0;
          occurrences.set(normalizedName, stepOccurrence + 1);
          const path = [...parentPath, name];
          const stepStatus = typeof step.status === 'string' ? step.status : 'unknown';
          const statusDetails = step.statusDetails as Record<string, unknown> | undefined;
          result.allureSteps!.push({
            name,
            status: stepStatus,
            message: typeof statusDetails?.message === 'string' ? statusDetails.message : undefined,
            trace: typeof statusDetails?.trace === 'string' ? statusDetails.trace : undefined,
            path,
          });
          for (const att of this.asArray(step.attachments as unknown)) {
            const a = att as Record<string, unknown>;
            if (typeof a.source === 'string' && typeof a.type === 'string') {
              tasks.push({ ...identity, itemTitle, outlineParameters, outlineParameterValues, stepPath: path, stepOccurrence, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
            }
          }
          visit(step.steps, path);
        }
      };
      visit(data.steps);
      const stepCounts = new Map<string, number>();
      for (const step of result.allureSteps!) {
        const key = normalizeStepEvidenceName(step.name);
        stepCounts.set(key, (stepCounts.get(key) ?? 0) + 1);
      }
      for (const task of tasks.slice(resultTaskOffset)) {
        const stepName = task.stepPath?.[task.stepPath.length - 1];
        if (stepName) task.stepOccurrenceCount = stepCounts.get(normalizeStepEvidenceName(stepName));
      }
      results.push(result);

      for (const att of this.asArray(data.attachments as unknown)) {
        const a = att as Record<string, unknown>;
        if (typeof a.source === 'string' && typeof a.type === 'string')
          tasks.push({ ...identity, itemTitle, outlineParameters, outlineParameterValues, source: a.source, displayName: String(a.name ?? a.source), mimeType: a.type });
      }

    }
    return { results, tasks };
  }

  private resolveOutlineChildByParameters<T extends { tcRefId?: string; title?: string; snapshotTitle?: string | null; testCase?: { title?: string | null } | null }>(
    parentRefId: string | undefined,
    parameters: string[] | undefined,
    candidates: T[],
  ): T | null {
    const normalizedParentRef = tryNormalizeTcRefId(parentRefId);
    if (!normalizedParentRef || /#\d+$/.test(normalizedParentRef) || !parameters?.length) return null;
    const expectedRowId = normalizeStepEvidenceName(parameters.join('-'));
    const matches = candidates.filter((candidate) => {
      const childRef = tryNormalizeTcRefId(candidate.tcRefId);
      const candidateTitle = candidate.title ?? candidate.snapshotTitle ?? candidate.testCase?.title ?? '';
      if (!childRef || childRef.replace(/#\d+$/, '') !== normalizedParentRef || !/#\d+$/.test(childRef) || !candidateTitle) return false;
      const rowId = candidateTitle.match(/\[([^\[\]]*)\]\s*$/)?.[1];
      return rowId !== undefined && normalizeStepEvidenceName(rowId) === expectedRowId;
    });
    return matches.length === 1 ? matches[0] : null;
  }

  private resolveOutlineChildFromSnapshot(
    parentRefId: string | undefined,
    values: Record<string, string> | undefined,
    items: TestRunItem[],
  ): TestRunItem | null {
    const ref = tryNormalizeTcRefId(parentRefId);
    if (!ref || parseTcRefId(ref).outlineIdx != null || !values || !Object.keys(values).length) return null;
    const children = items.filter((item) => item.parentOutlineId != null && item.tcRefId &&
      parseTcRefId(item.tcRefId).refId === ref);
    const parentIds = new Set(children.map((item) => item.parentOutlineId));
    const matches: Array<{ parentId: number; outlineIdx: number }> = [];
    for (const parent of items.filter((item) => parentIds.has(item.id))) {
      const expanded = expandScenarioOutline(extractRawContent(parent.snapshotSteps));
      for (const row of expanded?.rows ?? []) {
        const expected = Object.entries(row.exampleValues);
        if (expected.length && expected.every(([key, value]) => values[key] === value)) {
          matches.push({ parentId: parent.id, outlineIdx: row.outlineIdx });
        }
      }
    }
    // Check the entire frozen table before filtering to selected rows: duplicate
    // values must not redirect an unselected row's result to its selected sibling.
    if (matches.length !== 1) return null;
    const selected = children.filter((item) => item.parentOutlineId === matches[0].parentId &&
      item.outlineIdx === matches[0].outlineIdx);
    return selected.length === 1 ? selected[0] : null;
  }

  private mergeAllureStepEvidence(
    junitResults: NormalizedIngestResult[],
    allureResults: NormalizedIngestResult[],
  ): NormalizedIngestResult[] {
    const outlineTargets = new Map<NormalizedIngestResult, NormalizedIngestResult>();
    for (const allure of allureResults) {
      const target = this.resolveOutlineChildByParameters(allure.tcRefId, allure.outlineParameters, junitResults);
      if (target) outlineTargets.set(allure, target);
    }
    const identityMatches = (left: NormalizedIngestResult, right: NormalizedIngestResult) => {
      const leftRef = tryNormalizeTcRefId(left.tcRefId);
      const rightRef = tryNormalizeTcRefId(right.tcRefId);
      if (leftRef && rightRef) return leftRef === rightRef || outlineTargets.get(right) === left;
      if (left.testCaseId && right.testCaseId) return left.testCaseId === right.testCaseId;
      return !!left.title && !!right.title && normalizeStepEvidenceName(left.title) === normalizeStepEvidenceName(right.title);
    };
    const standaloneRef = (result: NormalizedIngestResult): string | null => {
      const ref = tryNormalizeTcRefId(result.tcRefId);
      // A parent tag plus parameters cannot identify an outline row on its own.
      if (ref && (result.outlineParameters?.length || Object.keys(result.outlineParameterValues ?? {}).length) &&
        parseTcRefId(ref).outlineIdx == null) return null;
      return ref;
    };
    const merged = junitResults.map((result) => {
      const matches = allureResults.filter((allure) => identityMatches(result, allure));
      if (matches.length !== 1) return result;
      const ref = tryNormalizeTcRefId(result.tcRefId) ?? standaloneRef(matches[0]);
      return {
        ...result,
        ...(ref && !tryNormalizeTcRefId(result.tcRefId) ? { tcRefId: ref } : {}),
        errorLog: result.errorLog ?? matches[0].errorLog,
        errorStack: result.errorStack ?? matches[0].errorStack,
        allureSteps: matches[0].allureSteps ?? [],
      };
    });
    const reportedRefs = new Set(merged.map((result) => tryNormalizeTcRefId(result.tcRefId)).filter(Boolean));
    // Pytest JUnit may omit refs and use function names unrelated to saved titles.
    // Allure's explicit refs/reference tags can report these outcomes directly.
    const missingRefResults = allureResults.filter((result) => {
      const ref = standaloneRef(result);
      return ref != null && !reportedRefs.has(ref) && !outlineTargets.has(result);
    });
    return [...merged, ...missingRefResults];
  }

  private async loadAllureEmbeddedMap(projectId: number): Promise<Map<string, string[]>> {
    const embeddedCases = await this.testCaseRepo.find({
      where: { projectId, isEmbedded: true },
      select: ['title', 'content'],
      // A trashed embedded scenario must still expand for results already in flight.
      withDeleted: true,
    });
    const allureEmbeddedMap = new Map<string, string[]>();
    const embeddedByTitle = new Map<string, TestCase[]>();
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

  private getSnapshotStepCandidates(
    item: TestRunItem,
    embeddedMap: Map<string, string[]> = new Map(),
  ): Array<{ index: number; text: string }> {
    const backgroundSteps = item.snapshotBackground
      ? parseStepsWithTables(item.snapshotBackground)
      : [];
    const expandEmbedded = (steps: Array<{ text: string }>, seen = new Set<string>(), depth = 10): Array<{ text: string }> => {
      if (depth <= 0) return steps;
      const expanded: Array<{ text: string }> = [];
      for (const step of steps) {
        const call = step.text.match(/^\s*(?:Given|When|Then|And|But)\s+call\s*\(\s*"([^"]+)"\s*\)/i);
        const calledName = call?.[1];
        const key = calledName?.toLocaleLowerCase();
        const embedded = key ? embeddedMap.get(key) : undefined;
        if (!calledName || !embedded || seen.has(key!)) {
          expanded.push(step);
          continue;
        }
        const nextSeen = new Set(seen);
        nextSeen.add(key!);
        expanded.push(...expandEmbedded(embedded.map((text) => ({ text })), nextSeen, depth - 1));
      }
      return expanded;
    };
    const frozenScenarioSteps = item.snapshotStepsList?.length
      ? item.snapshotStepsList
      : parseStepsWithTables(extractRawContent(item.snapshotSteps));
    const scenarioSteps = expandEmbedded(frozenScenarioSteps);
    return [
      ...backgroundSteps.map((step, index) => ({ index, text: step.text })),
      ...scenarioSteps.map((step, index) => ({ index: backgroundSteps.length + index, text: step.text })),
    ];
  }

  private mapAllureStepEvidence(
    item: TestRunItem,
    evidence: AllureStepEvidence[],
    embeddedMap: Map<string, string[]> = new Map(),
  ): {
    statuses: Array<{ index: number; status: string; stepKey: string; stepName: string; stepIdentityCount: number; message?: string; trace?: string; allureStatus: string }>;
    unmatched: AllureStepEvidence[];
  } {
    const candidates = this.getSnapshotStepCandidates(item, embeddedMap);
    const reportCounts = new Map<string, number>();
    for (const step of evidence) {
      const key = normalizeStepEvidenceName(step.name);
      reportCounts.set(key, (reportCounts.get(key) ?? 0) + 1);
    }
    const candidateByName = new Map<string, Array<{ index: number; text: string }>>();
    for (const candidate of candidates) {
      const key = normalizeStepEvidenceName(candidate.text);
      candidateByName.set(key, [...(candidateByName.get(key) ?? []), candidate]);
    }
    const occurrences = new Map<string, number>();
    const statuses: Array<{ index: number; status: string; stepKey: string; stepName: string; stepIdentityCount: number; message?: string; trace?: string; allureStatus: string }> = [];
    const unmatched: AllureStepEvidence[] = [];
    for (const step of evidence) {
      const key = normalizeStepEvidenceName(step.name);
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      const matches = candidateByName.get(key) ?? [];
      // Text is the identity evidence. Duplicate names are only assigned by
      // occurrence when the report and frozen snapshot contain the same count.
      const index = matches.length === 1 && reportCounts.get(key) === 1
        ? matches[0].index
        : matches.length > 1 && matches.length === reportCounts.get(key)
          ? matches[occurrence]?.index
          : undefined;
      const status = allureStepStatus(step.status);
      if (index === undefined || !status) {
        unmatched.push(step);
        continue;
      }
      statuses.push({
        index,
        status,
        stepKey: buildStepEvidenceKey(step.name, occurrence),
        stepName: step.name,
        stepIdentityCount: reportCounts.get(key) ?? 1,
        message: step.message,
        trace: step.trace,
        allureStatus: step.status,
      });
    }
    return { statuses, unmatched };
  }

  private isZipIngestFile(file: Express.Multer.File): boolean {
    const filename = file.originalname?.toLowerCase() ?? '';
    const mimetype = file.mimetype?.toLowerCase() ?? '';
    if (filename.endsWith('.zip') || mimetype.includes('zip')) return true;
    return file.buffer?.subarray(0, 2).toString() === 'PK';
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
    finalizeIngest: (dto: T, idempotencyKeyHeader?: string) => Promise<TestRun>,
    errorMessage: string,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    this.validateJunitIngestFile(file, errorMessage);
    const results = this.parseJunitXml(file.buffer);
    return finalizeIngest({
      ...dto,
      results,
    } as T, idempotencyKeyHeader);
  }

  private buildIngestArtifactStoredName(testRunId: number, itemId: number, idempotencyKey: string, source: string): string {
    return `test-runs/${testRunId}/ingests/${encodeURIComponent(idempotencyKey)}/${itemId}/${encodeURIComponent(source)}`;
  }

  private buildIngestArtifactStoredNamePrefix(testRunId: number, idempotencyKey: string): string {
    return `test-runs/${testRunId}/ingests/${encodeURIComponent(idempotencyKey)}/`;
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
    const prefix = this.buildIngestArtifactStoredNamePrefix(testRunId, idempotencyKey);
    await this.artifactRepo
      .createQueryBuilder()
      .update(TestRunArtifact)
      .set({ testRunIngestId: ingestId })
      .where('storedName LIKE :prefix', { prefix: `${prefix}%` })
      .andWhere('testRunIngestId IS NULL')
      .execute();
  }

  private async persistIngestRecord(prepared: PreparedAutomatedIngest, testRunId: number): Promise<number | null> {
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

  private async attachIngestHistory(executions: TestRunExecution[]): Promise<void> {
    const ids = executions.map((execution) => execution.id);
    if (!ids.length) return;
    const ingests = (await this.ingestRepo.find({
      where: { testRunExecutionId: In(ids) },
      order: { githubRunAttempt: 'ASC', createdAt: 'ASC', id: 'ASC' },
    })) ?? [];
    for (const execution of executions) {
      execution.ingestHistory = ingests
        .filter((ingest) => ingest.testRunExecutionId === execution.id)
        .map((ingest) => ({
          id: ingest.id,
          githubRunAttempt: ingest.githubRunAttempt,
          sourceDigest: ingest.sourceDigest,
          githubRunId: ingest.githubRunId,
          createdAt: ingest.createdAt,
        }));
      execution.hasAllureSource = ingests.some(
        (ingest) => ingest.testRunExecutionId === execution.id && !!ingest.rawArtifactKey,
      );
    }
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
            ? this.resolveOutlineChildFromSnapshot(task.tcRefId, task.outlineParameterValues, run.items)
            : this.resolveOutlineChildByParameters(task.tcRefId, task.outlineParameters, executableItems))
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
        const candidates = this.getSnapshotStepCandidates(item, embeddedMap).filter(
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

      const key = this.buildIngestArtifactStoredName(run.id, item.id, idempotencyKey, task.source);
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

  private isAllureSubReportXml(filename: string): boolean {
    return /(?:^|\/)allure[-_]results\//i.test(filename);
  }

  private async parseReportsZip(buffer: Buffer): Promise<ParsedReportsZip> {
    const zip = await JSZip.loadAsync(buffer);
    const junitResults: NormalizedIngestResult[] = [];
    const allureBuffers: Buffer[] = [];
    const zipByBasename = new Map<string, ZipFileEntry>();
    for (const [filename, file] of Object.entries(zip.files)) {
      if (!file.dir) {
        zipByBasename.set(filename.split('/').pop()!, file);
      }
      if (file.dir) continue;
      if (filename.endsWith('.xml') && !this.isAllureSubReportXml(filename)) {
        try {
          junitResults.push(...this.parseJunitXml(await file.async('nodebuffer')));
        } catch {
          // Ignore non-JUnit XML files bundled next to the report.
        }
      } else if (filename.endsWith('-result.json')) {
        allureBuffers.push(await file.async('nodebuffer'));
      }
    }
    const parsedAllure = this.parseAllureResults(allureBuffers);
    const allureTasks = parsedAllure.tasks.map((task) => {
      const child = this.resolveOutlineChildByParameters(task.tcRefId, task.outlineParameters, junitResults);
      return child?.tcRefId ? { ...task, resolvedTcRefId: child.tcRefId } : task;
    });
    return {
      allureResults: parsedAllure.results,
      allureTasks,
      zipByBasename,
      junitResults: this.mergeAllureStepEvidence(junitResults, parsedAllure.results),
    };
  }

  private async completeGithubZipIngest(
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
      ? this.buildRawIngestArtifactKey(dto.runId, dto.executionId, dto.githubRunAttempt, dto.sourceDigest)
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
    return this.findOne(finalized.run.id);
  }

  private async ingestQaArtifact(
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
    return this.completeGithubZipIngest(dto, await this.parseReportsZip(buffer), idempotencyKeyHeader, buffer);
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

  private buildRawIngestArtifactKey(
    runId: number,
    executionId: number,
    githubRunAttempt: number,
    digest: string,
  ): string {
    return `test-runs/${runId}/executions/${executionId}/github-attempts/${githubRunAttempt}/${digest}/raw.zip`;
  }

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
      return { existingRun: await this.findOne(existingIngest.testRunId), idempotencyKey };
    }

    const run = await this.findOne(params.runId);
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
      return { existingRun: await this.findOne(run.id, execution.id), idempotencyKey };
    }
    if (execution.id !== run.currentExecutionId) {
      run.items = await this.loadExecutionItems(execution.id);
      run.currentExecution = execution;
    }

    const allureEmbeddedMap = params.results.some((result) => result.allureSteps?.length)
      ? await this.loadAllureEmbeddedMap(run.projectId)
      : new Map<string, string[]>();

    const executableItems = run.items.filter((item) => item.tcRefId != null);
    const reportedRefs = new Set(params.results.map((result) => tryNormalizeTcRefId(result.tcRefId)).filter(Boolean));
    const resolvedOutlines = (params.allureOutlineResults ?? []).flatMap((result) => {
      const child = this.resolveOutlineChildFromSnapshot(result.tcRefId, result.outlineParameterValues, run.items);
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
        ? this.mapAllureStepEvidence(item, result.allureSteps, allureEmbeddedMap)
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
    const summary = this.computeExecutionSummary(allItems);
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

  async findByProject(projectId: number, query?: QueryTestRunDto): Promise<{ data: TestRun[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const measuredOnly = query?.membership === 'measured';
    const page = measuredOnly ? 1 : (query?.page ?? 1);
    const limit = measuredOnly ? 50 : (query?.limit ?? 20);
    const skip = (page - 1) * limit;

    const qb = this.runRepo
      .createQueryBuilder('run')
      .leftJoinAndSelect('run.testSuiteWorkflow', 'testSuiteWorkflow')
      .leftJoinAndSelect('run.executions', 'currentExecution', 'currentExecution.id = run.currentExecutionId')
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
    if (query?.membership === 'measured' || query?.membership === 'other') {
      const membership = query.membership === 'measured' ? 'EXISTS' : 'NOT EXISTS';
      qb.andWhere(`${membership} (
        SELECT 1 FROM project_dashboard_automation_test_runs measured
        WHERE measured."testRunId" = run.id AND measured."projectId" = run."projectId"
      )`);
    }

    qb.orderBy('run.createdAt', 'DESC').addOrderBy('run.id', 'DESC').skip(skip).take(limit);
    const [data, total] = await qb.getManyAndCount();
    for (const run of data) {
      const current = run.executions?.[0] ?? run.currentExecution ?? null;
      run.currentExecution = current;
      run.items = [];
    }

    const executionIds = data
      .map((run) => run.currentExecutionId ?? run.currentExecution?.id)
      .filter((id): id is number => typeof id === 'number' && Number.isFinite(id));

    if (executionIds.length > 0) {
      const items = await this.itemRepo.find({
        where: { testRunExecutionId: In(executionIds) },
        select: ['id', 'testRunExecutionId', 'executionStatus', 'parentOutlineId', 'tcRefId'],
      });
      const summaryByExecution = new Map<number, TestRunExecutionSummary>();
      for (const id of executionIds) {
        summaryByExecution.set(id, { total: 0, executed: 0, byExecutionStatus: {} });
      }
      for (const item of items) {
        if (!item.testRunExecutionId) continue;
        const isOutlineParent = item.parentOutlineId == null && item.tcRefId == null;
        if (isOutlineParent) continue;
        const summary = summaryByExecution.get(item.testRunExecutionId);
        if (!summary) continue;
        summary.total += 1;
        summary.byExecutionStatus[item.executionStatus] =
          (summary.byExecutionStatus[item.executionStatus] ?? 0) + 1;
      }
      for (const summary of summaryByExecution.values()) {
        summary.executed = summary.total - (summary.byExecutionStatus.not_executed ?? 0);
      }
      for (const run of data) {
        const currentId = run.currentExecutionId ?? run.currentExecution?.id;
        if (currentId) {
          const summary = summaryByExecution.get(currentId);
          if (summary) {
            if (run.currentExecution) {
              run.currentExecution.summary = summary;
            }
            run.summary = summary;
          }
        }
      }
    }

    const runsWithoutExecution = data.filter((run) => !run.currentExecutionId);
    if (runsWithoutExecution.length > 0) {
      const runIds = runsWithoutExecution.map((run) => run.id);
      const items = await this.itemRepo.find({
        where: { testRunId: In(runIds) },
        select: ['id', 'testRunId', 'executionStatus', 'parentOutlineId', 'tcRefId'],
      });
      const summaryByRun = new Map<number, TestRunExecutionSummary>();
      for (const id of runIds) {
        summaryByRun.set(id, { total: 0, executed: 0, byExecutionStatus: {} });
      }
      for (const item of items) {
        const isOutlineParent = item.parentOutlineId == null && item.tcRefId == null;
        if (isOutlineParent) continue;
        const summary = summaryByRun.get(item.testRunId);
        if (!summary) continue;
        summary.total += 1;
        summary.byExecutionStatus[item.executionStatus] =
          (summary.byExecutionStatus[item.executionStatus] ?? 0) + 1;
      }
      for (const summary of summaryByRun.values()) {
        summary.executed = summary.total - (summary.byExecutionStatus.not_executed ?? 0);
      }
      for (const run of runsWithoutExecution) {
        const summary = summaryByRun.get(run.id);
        if (summary) {
          run.summary = summary;
        }
      }
    }

    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async findByTestCase(
    testCaseId: number,
    limit = 6,
  ): Promise<{ id: number; name: string; status: string; executionStatus: string; createdAt: Date }[]> {
    const items = await this.itemRepo
      .createQueryBuilder('item')
      .innerJoinAndSelect('item.testRun', 'testRun')
      .where('item.testCaseId = :testCaseId', { testCaseId })
      .andWhere('item.testRunExecutionId = testRun.currentExecutionId')
      // A flattened Scenario Outline has a structural parent plus one child
      // per Examples row. History is one entry per run, so select the parent
      // (or normal item), never the resolved children.
      .andWhere('item.parentOutlineId IS NULL')
      .orderBy('testRun.createdAt', 'DESC')
      .take(limit)
      .getMany();
    return items.map((item) => ({
      id: item.testRun.id,
      name: item.testRun.name,
      status: item.testRun.status,
      executionStatus: item.executionStatus,
      createdAt: item.testRun.createdAt,
    }));
  }

  private async attachIngestDiagnostics(executions: TestRunExecution[]): Promise<void> {
    const legacyExecutions = executions.filter((execution) => execution.ingestDiagnostics == null);
    if (!legacyExecutions.length) return;
    const ingests = await this.ingestRepo.find({
      where: { testRunExecutionId: In(legacyExecutions.map((execution) => execution.id)) },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    for (const execution of executions) {
      // Modern outcomes persist their diagnostics with execution.status. Do not
      // replace them with an older ingest while attachment persistence is pending.
      if (execution.ingestDiagnostics != null) continue;
      const latest = (ingests ?? []).find((ingest) => ingest.testRunExecutionId === execution.id);
      execution.ingestDiagnostics = latest?.diagnostics ?? (latest?.driftedRefs?.length
        ? { driftedRefs: latest.driftedRefs, unattributedResults: [] } : null);
    }
  }

  async findOne(
    id: number,
    executionId?: number,
    options?: { includeItems?: boolean },
  ): Promise<TestRun> {
    const includeItems = options?.includeItems !== false;
    const run = await this.runRepo.findOne({
      where: { id },
      relations: ['testSuiteWorkflow'],
    });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);

    if (run.currentExecutionId) {
      const execution = await this.getExecutionOrCurrent(run, executionId);
      run.items = includeItems ? await this.loadExecutionItems(execution.id) : [];
      await this.attachIngestDiagnostics([execution]);
      await this.attachIngestHistory([execution]);
      run.currentExecution = execution;
    } else {
      // Legacy/robustness path: run without executions (should not happen post-migration).
      run.items = includeItems
        ? await this.itemRepo.find({
            where: { testRunId: id },
            relations: [
              'testCase',
              'testCase.folder',
              'testCase.folder.parent',
              'testCase.folder.parent.parent',
              'artifacts',
            ],
            withDeleted: true,
            order: { id: 'ASC' },
          })
        : [];
      run.currentExecution = null;
    }
    return run;
  }

  async findTestCaseList(id: number): Promise<string[]> {
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    const items = await this.itemRepo.find({
      where: run.currentExecutionId
        ? { testRunExecutionId: run.currentExecutionId }
        : { testRunId: id },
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
    const testCases = await this.testCaseRepo.find({ where: { id: In(selectedTestCaseIds) }, relations: TEST_CASE_SNAPSHOT_RELATIONS });
    const validIds = new Set(testCases.map((tc) => tc.id));
    const invalid = selectedTestCaseIds.filter((id) => !validIds.has(id));
    if (invalid.length) {
      throw new NotFoundException(`Test cases not found: ${invalid.join(', ')}`);
    }
    this.assertTestCasesRunnable(testCases);
    const outlineSelections = this.validateOutlineSelections(testCases, dto.outlineSelections);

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
    if (testSuiteWorkflowId) {
      const workflow = await this.workflowRepo.findOne({ where: { id: testSuiteWorkflowId, suiteId: testSuiteId ?? undefined } });
      if (!workflow) throw new NotFoundException(`Workflow #${testSuiteWorkflowId} not found for selected suite`);
    }
    let executionLayout: ExecutionLayout | null = null;
    if (dto.executionMode === 'automated') {
      if (!dto.executionLayout) {
        throw new BadRequestException('Execution layout is required for automated test runs');
      }
      executionLayout = this.validateExecutionLayoutForSave(
        dto.executionLayout as ExecutionLayout,
        projectId,
        testCases,
        selectedTestCaseIds,
        dto.outlineSelections ?? [],
      );
    }
    const selectedWorkflow = testSuiteWorkflowId
      ? await this.workflowRepo.findOne({ where: { id: testSuiteWorkflowId } })
      : null;
    const project = dto.executionMode === 'automated'
      ? await this.projectRepo.findOne({ where: { id: projectId } })
      : null;

    const savedRunId = await this.dataSource.transaction(async (em) => {
      const savedRun = await em.save(em.create(TestRun, {
        name: dto.name,
        description: dto.description ?? null,
        status: dto.executionMode === 'automated' ? 'created' : 'not_started',
        projectId,
        testSuiteId,
        testSuiteWorkflowId,
        executionMode: dto.executionMode ?? 'manual',
        scope: dto.scope ?? 'subset',
        scopeFilter: dto.scopeFilter ?? null,
        branch: dto.branch ?? null,
        commit: dto.commit ?? null,
      }));

      if (dto.executionMode === 'automated') {
        const automationBranch = dto.branch?.trim() || selectedWorkflow?.defaultBranch?.trim() || DEFAULT_GITHUB_BRANCH;
        await em.save(em.create(TestRunAutomationConfig, {
          testRunId: savedRun.id,
          testSuiteWorkflowId,
          branch: automationBranch,
          commit: dto.commit?.trim() || null,
          version: 1,
          outlineSelections: dto.outlineSelections ?? [],
          executionLayout,
        }));
        await em.save(selectedTestCaseIds.map((testCaseId) =>
          em.create(TestRunConfiguredTestCase, { testRunId: savedRun.id, testCaseId }),
        ));
      }

      const execution = await em.save(em.create(TestRunExecution, {
        testRunId: savedRun.id,
        executionIndex: 1,
        status: savedRun.status,
        trigger: 'manual',
        branch: savedRun.branch ?? null,
        commit: savedRun.commit ?? null,
        configurationVersion: dto.executionMode === 'automated' ? 1 : null,
        testSuiteWorkflowId: dto.executionMode === 'automated' ? testSuiteWorkflowId : null,
        workflowName: dto.executionMode === 'automated' ? selectedWorkflow?.name ?? null : null,
        githubRepoOwner: dto.executionMode === 'automated' ? project?.githubRepoOwner?.trim() || null : null,
        githubRepoName: dto.executionMode === 'automated' ? selectedWorkflow?.githubRepoName?.trim() || null : null,
        githubWorkflowFile: dto.executionMode === 'automated' ? selectedWorkflow?.workflowFile ?? null : null,
        createdByUserId: actor.id ?? null,
      }));
      savedRun.currentExecutionId = execution.id;
      await em.save(savedRun);

      const snapshots = testCases.map((tc) =>
        em.create(TestRunSnapshot, {
          testRunId: savedRun.id,
          testRunExecutionId: execution.id,
          testCaseId: tc.id,
          snapshotRefId: normalizeSourceRefId(tc.refId),
          snapshotTitle: tc.title,
          snapshotSteps: { rawContent: tc.content ?? '' },
          snapshotBackground: getSnapshotBackground(tc),
          snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
          snapshotFolderId: tc.folderId ?? null,
        }),
      );
      const savedSnapshots = await em.save(snapshots);
      const snapshotByTestCaseId = new Map<number, TestRunSnapshot>(
        savedSnapshots
          .filter((snapshot) => snapshot.testCaseId != null)
          .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
      );

      await this.saveExpandedItems(
        testCases,
        snapshotByTestCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        savedRun.id,
        execution.id,
        outlineSelections,
      );

      return savedRun.id;
    });

    const result = await this.findOne(savedRunId);
    this.auditLog?.log('TestRun', result.id, result.projectId, 'created', actor, {
      after: snapshotTestRun(result),
      testCaseIds: selectedTestCaseIds,
    });
    return result;
  }

  async update(id: number, dto: UpdateTestRunDto, actor: AuditActor = { id: null, sub: null }): Promise<TestRun> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);

    if (dto.status && run.executionMode === 'automated') {
      throw new BadRequestException('Automated run status is reported by the automation pipeline');
    }
    if (run.executionMode === 'automated' && (dto.name !== undefined || dto.description !== undefined)) {
      throw new BadRequestException('Update automated run metadata through the automation configuration endpoint');
    }
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (!name) throw new BadRequestException('Test run name is required');
      run.name = name;
    }
    if (dto.description !== undefined) run.description = dto.description?.trim() || null;
    if (dto.status !== undefined) run.status = dto.status;
    await this.runRepo.save(run);
    if (dto.status && run.currentExecutionId) {
      await this.executionRepo.update({ id: run.currentExecutionId }, { status: dto.status });
    }
    const updated = await this.findOne(id);
    const after = snapshotTestRun(updated);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, { before, after, changes });
    }
    return updated;
  }

  async getAutomationConfiguration(id: number): Promise<TestRunAutomationConfiguration> {
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    if (run.executionMode !== 'automated') {
      throw new BadRequestException('Automation configuration is only available for automated test runs');
    }
    if (!run.testSuiteId) {
      throw new BadRequestException('Automated test run has no test suite');
    }

    const [config, suite, workflows, configuredCases] = await Promise.all([
      this.automationConfigRepo.findOne({ where: { testRunId: id }, relations: ['workflow'] }),
      this.testSuiteRepo.findOne({ where: { id: run.testSuiteId, projectId: run.projectId } }),
      this.workflowRepo.find({ where: { suiteId: run.testSuiteId }, order: { isDefault: 'DESC', name: 'ASC' } }),
      this.configuredTestCaseRepo.find({ where: { testRunId: id }, order: { testCaseId: 'ASC' } }),
    ]);
    if (!config) throw new NotFoundException(`Automation configuration for test run #${id} not found`);
    if (!suite) throw new NotFoundException(`Test suite #${run.testSuiteId} not found`);
    const configuredTestCases = configuredCases.length
      ? await this.testCaseRepo.find({
          where: { id: In(configuredCases.map((item) => item.testCaseId)) },
          select: ['id', 'content'],
        })
      : [];

    return {
      testRunId: id,
      version: config.version,
      name: run.name,
      description: run.description ?? null,
      testSuiteId: suite.id,
      testSuiteName: suite.name,
      testSuiteWorkflowId: config.testSuiteWorkflowId,
      workflow: config.workflow ?? null,
      availableWorkflows: workflows,
      executionLayout: config.executionLayout ?? null,
      branch: config.branch,
      commit: config.commit ?? null,
      testCaseIds: configuredCases.map((item) => item.testCaseId),
      testCaseCount: configuredCases.length,
      scopeRemovals: await this.loadScopeRemovals(id),
      emptyJobs: (config.executionLayout?.jobs ?? [])
        .filter((job) => job.assignments.length === 0)
        .map((job) => ({ id: job.id ?? null, name: job.name })),
      outlineSelections: config.outlineSelections ?? [],
      executableScenarioCount: configuredTestCases.reduce((count, testCase) => {
        const selected = (config.outlineSelections ?? []).find((selection) => selection.testCaseId === testCase.id);
        if (selected) return count + selected.rowIndexes.length;
        return count + (expandScenarioOutline(testCase.content ?? '')?.rows.length ?? 1);
      }, 0),
      updatedAt: config.updatedAt,
    };
  }

  /**
   * Future-scope entries removed by test case deletion that nobody has reviewed
   * yet — the repair state shown in run settings and on job pages.
   */
  private async loadScopeRemovals(testRunId: number) {
    const rows: {
      id: number; testCaseId: number; kind: string; payload: { jobName?: string } | null;
      refId: string; title: string; deletedAt: Date | null;
    }[] = await this.dataSource.query(
      `SELECT r.id, r."testCaseId", r.kind, r.payload, tc."refId", tc.title, tc."deletedAt"
       FROM test_case_trash_removals r JOIN test_cases tc ON tc.id = r."testCaseId"
       WHERE r."testRunId" = $1 ORDER BY r.id`,
      [testRunId],
    );
    return rows.map((row) => ({
      id: row.id,
      testCaseId: row.testCaseId,
      refId: row.refId,
      title: row.title,
      kind: row.kind,
      jobName: row.payload?.jobName ?? null,
      caseState: row.deletedAt ? 'trashed' as const : 'restored' as const,
    }));
  }

  async listAutomationConfigurationBranches(
    id: number,
    workflowId: number,
    userId: number | null,
  ) {
    const run = await this.runRepo.findOne({ where: { id } });
    if (!run) throw new NotFoundException(`Test run #${id} not found`);
    if (run.executionMode !== 'automated' || !run.testSuiteId) {
      throw new BadRequestException('Branch discovery is only available for configured automated test runs');
    }
    const workflow = await this.workflowRepo.findOne({ where: { id: workflowId, suiteId: run.testSuiteId } });
    if (!workflow) throw new NotFoundException(`Workflow #${workflowId} not found for this test run`);
    const repoName = workflow.githubRepoName?.trim();
    if (!repoName) throw new BadRequestException('Workflow GitHub repository is not configured');
    if (!userId) throw new BadRequestException('Authenticated user is required to list GitHub branches');
    return this.githubService.listBranches(run.projectId, repoName, userId);
  }

  async updateAutomationConfiguration(
    id: number,
    dto: UpdateTestRunAutomationConfigurationDto,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRunAutomationConfiguration> {
    const sourceRun = await this.runRepo.findOne({ where: { id } });
    if (!sourceRun) throw new NotFoundException(`Test run #${id} not found`);
    const before = await this.getAutomationConfiguration(id);
    const normalizedName = dto.name.trim();
    const normalizedDescription = dto.description?.trim() || null;
    const normalizedBranch = dto.branch.trim();
    const normalizedCommit = dto.commit?.trim() || null;
    const selectedTestCaseIds = [...new Set(dto.testCaseIds)];

    if (!normalizedName) throw new BadRequestException('Test run name is required');
    if (!normalizedBranch) throw new BadRequestException('Branch or tag is required');

    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${id} not found`);
      if (run.executionMode !== 'automated' || !run.testSuiteId) {
        throw new BadRequestException('Only automated test runs have automation configuration');
      }
      const config = await em.findOne(TestRunAutomationConfig, {
        where: { testRunId: id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!config) throw new NotFoundException(`Automation configuration for test run #${id} not found`);
      if (config.version !== dto.expectedVersion) {
        throw new ConflictException('Automation configuration changed since it was opened. Reload the latest settings.');
      }

      const workflow = await em.findOne(TestSuiteWorkflow, {
        where: { id: dto.testSuiteWorkflowId, suiteId: run.testSuiteId },
      });
      if (!workflow) throw new NotFoundException(`Workflow #${dto.testSuiteWorkflowId} not found for this test suite`);
      if (!workflow.githubRepoName?.trim() || !workflow.workflowFile?.trim()) {
        throw new BadRequestException('Selected workflow must have a GitHub repository and workflow file');
      }

      const testCases = await em.find(TestCase, {
        where: { id: In(selectedTestCaseIds) },
        relations: TEST_CASE_SNAPSHOT_RELATIONS,
      });
      const foundIds = new Set(testCases.map((testCase) => testCase.id));
      const missingIds = selectedTestCaseIds.filter((testCaseId) => !foundIds.has(testCaseId));
      if (missingIds.length) throw new NotFoundException(`Test cases not found: ${missingIds.join(', ')}`);
      const invalidCases = testCases.filter((testCase) =>
        testCase.projectId !== run.projectId ||
        testCase.isEmbedded ||
        testCase.folder?.testSuiteId !== run.testSuiteId,
      );
      if (invalidCases.length) {
        throw new BadRequestException('All configured test cases must be non-embedded cases from the test run suite');
      }
      this.assertTestCasesRunnable(testCases);
      this.validateOutlineSelections(testCases, dto.outlineSelections);

      const nextOutlineSelections = dto.outlineSelections ?? config.outlineSelections ?? [];
      let executionLayout: ExecutionLayout | null = config.executionLayout ?? null;
      if (dto.executionLayout !== undefined) {
        if (dto.executionLayout == null) {
          throw new BadRequestException('Execution layout is required for automated test runs');
        }
        executionLayout = this.validateExecutionLayoutForSave(
          dto.executionLayout as ExecutionLayout,
          run.projectId,
          testCases,
          selectedTestCaseIds,
          nextOutlineSelections,
        );
      } else if (executionLayout) {
        executionLayout = this.validateExecutionLayoutForSave(
          executionLayout,
          run.projectId,
          testCases,
          selectedTestCaseIds,
          nextOutlineSelections,
        );
      } else {
        throw new BadRequestException('Execution layout is required for automated test runs');
      }

      await em.update(TestRun, id, { name: normalizedName, description: normalizedDescription });
      await em.update(TestRunAutomationConfig, { testRunId: id }, {
        testSuiteWorkflowId: workflow.id,
        branch: normalizedBranch,
        commit: normalizedCommit,
        version: config.version + 1,
        outlineSelections: nextOutlineSelections,
        executionLayout,
      });
      await em.delete(TestRunConfiguredTestCase, { testRunId: id });
      await em.insert(TestRunConfiguredTestCase, selectedTestCaseIds.map((testCaseId) => ({
        testRunId: id,
        testCaseId,
      })));
    });

    const after = await this.getAutomationConfiguration(id);
    const previousIds = new Set(before.testCaseIds);
    const nextIds = new Set(after.testCaseIds);
    this.auditLog?.log('TestRun', id, sourceRun.projectId, 'updated', actor, {
      action: 'automation_configuration_updated',
      configurationVersion: { before: before.version, after: after.version },
      changes: computeDiff(
        { name: before.name, description: before.description, workflowId: before.testSuiteWorkflowId, branch: before.branch, commit: before.commit },
        { name: after.name, description: after.description, workflowId: after.testSuiteWorkflowId, branch: after.branch, commit: after.commit },
      ),
      addedTestCaseIds: after.testCaseIds.filter((testCaseId) => !previousIds.has(testCaseId)),
      removedTestCaseIds: before.testCaseIds.filter((testCaseId) => !nextIds.has(testCaseId)),
    });
    return after;
  }

  async remove(id: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const run = await this.findOne(id);
    const before = snapshotTestRun(run);
    const { id: runId, projectId } = run;
    // Artifacts span every execution of the run, not just the current one.
    const artifacts = await this.artifactRepo
      .createQueryBuilder('artifact')
      .innerJoin('artifact.testRunItem', 'item')
      .where('item.testRunId = :id', { id })
      .getMany();
    for (const artifact of artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.testRunReports?.deleteForTestRun(id);
    await this.runRepo.remove(run);
    this.auditLog?.log('TestRun', runId, projectId, 'deleted', actor, { before });
  }

  async syncSnapshots(
    id: number,
    mode: 'all' | 'not_executed_only',
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRun> {
    const run = await this.findOne(id, executionId);
    const execution = run.currentExecution ?? null;
    const before = snapshotTestRun(run);

    const itemsByCaseId = new Map<number, TestRunItem[]>();
    for (const item of run.items) {
      const group = itemsByCaseId.get(item.testCaseId) ?? [];
      group.push(item);
      itemsByCaseId.set(item.testCaseId, group);
    }
    const testCaseIds = [...itemsByCaseId.entries()]
      .filter(([, items]) => mode === 'all' || items.every((item) => item.executionStatus === 'not_executed'))
      .map(([testCaseId]) => testCaseId);

    if (!testCaseIds.length) return run;

    const testCases = await this.testCaseRepo.find({ where: { id: In(testCaseIds) }, relations: TEST_CASE_SNAPSHOT_RELATIONS });
    let syncedItemCount = 0;

    for (const tc of testCases) {
      const existingItems = itemsByCaseId.get(tc.id) ?? [];
      const snapshotPayload = {
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      };
      const existingSnapshotId = existingItems.find((item) => item.testRunSnapshotId)?.testRunSnapshotId ?? null;
      let snapshot = existingSnapshotId
        ? await this.snapshotRepo.findOne({ where: { id: existingSnapshotId, testRunId: run.id } })
        : null;
      if (snapshot) {
        Object.assign(snapshot, snapshotPayload);
      } else {
        snapshot = this.snapshotRepo.create({
          testRunId: run.id,
          testRunExecutionId: execution?.id ?? existingItems[0]?.testRunExecutionId,
          testCaseId: tc.id,
          ...snapshotPayload,
        });
      }
      snapshot = await this.snapshotRepo.save(snapshot);

      const blueprint = buildTestRunItemBlueprint(
        run.id,
        execution?.id ?? existingItems[0]?.testRunExecutionId!,
        tc,
        snapshot,
      );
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
      const resetResults = (item: TestRunItem) => {
        if (mode !== 'all') return;
        Object.assign(item, {
          executionStatus: 'not_executed',
          stepStatuses: null,
          notes: null,
          duration: null,
          errorLog: null,
          errorStack: null,
          retryCount: 0,
          attachments: null,
          jiraTicketId: null,
          jiraCommentId: null,
          jiraPostedAt: null,
        });
      };

      const outlineParent = blueprint.children.length > 0 || blueprint.parent.tcRefId == null;
      let parent = outlineParent
        ? existingItems.find((item) => item.parentOutlineId == null && item.tcRefId == null)
        : existingItems.find((item) => item.tcRefId === blueprint.parent.tcRefId);
      if (parent) {
        Object.assign(parent, structuralFields(blueprint.parent), { parentOutlineId: null });
        resetResults(parent);
        parent = await this.itemRepo.save(parent);
      } else {
        parent = await this.itemRepo.save(this.itemRepo.create(blueprint.parent as Partial<TestRunItem>));
      }

      const retainedIds = new Set<number>([parent.id]);
      for (const childBlueprint of blueprint.children) {
        let child = existingItems.find((item) => item.tcRefId === childBlueprint.tcRefId);
        if (child) {
          Object.assign(child, structuralFields(childBlueprint), { parentOutlineId: parent.id });
          resetResults(child);
          child = await this.itemRepo.save(child);
        } else {
          child = await this.itemRepo.save(this.itemRepo.create({
            ...childBlueprint,
            parentOutlineId: parent.id,
          } as Partial<TestRunItem>));
        }
        retainedIds.add(child.id);
      }

      const obsolete = existingItems
        .filter((item) => !retainedIds.has(item.id))
        .sort((a, b) => Number(b.parentOutlineId != null) - Number(a.parentOutlineId != null));
      for (const item of obsolete) {
        for (const artifact of item.artifacts ?? []) await this.storage.delete(artifact.storedName);
        await this.itemRepo.remove(item);
      }
      syncedItemCount += retainedIds.size;
    }

    if (mode === 'all' && execution) {
      execution.status = run.executionMode === 'manual' ? 'not_started' : 'created';
      execution.startedAt = null;
      execution.finishedAt = null;
      execution.callbackReceivedAt = null;
      execution.githubRunId = null;
      execution.githubWorkflowUrl = null;
      execution.githubCheckRunId = null;
      execution.githubActorUserId = null;
      await this.executionRepo.save(execution);
      await this.persistCurrentExecutionMirror(run, execution);
    }

    const updated = await this.findOne(id, executionId);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'sync_snapshots',
      mode,
      syncedItemCount,
      before,
      after,
      changes: computeDiff(before, after),
    });
    return updated;
  }

  /**
   * Closes over the current execution and starts a fresh one: claims the next
   * executionIndex under a pessimistic run lock, copies membership from the
   * current execution with content refreshed from the live test cases, resets
   * results, and flips run.currentExecutionId. Previous executions stay intact
   * (and editable/re-runnable).
   */
  async startNewExecution(
    runId: number,
    actor: AuditActor = { id: null, sub: null },
    opts?: { trigger?: TestRunExecutionTrigger; automationContext?: GithubDispatchContext },
  ): Promise<TestRun> {
    const trigger = opts?.trigger ?? 'manual';
    const execId = await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, {
        where: { id: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      if (run.executionMode === 'automated') {
        await this.assertGithubBuildSlotAvailable(em, runId);
      }

      const raw = await em
        .createQueryBuilder(TestRunExecution, 'execution')
        .select('MAX(execution.executionIndex)', 'max')
        .where('execution.testRunId = :runId', { runId })
        .getRawOne<{ max: string | null }>();
      const nextIndex = (Number(raw?.max) || 0) + 1;

      let caseIds: number[];
      let automationSnapshot: {
        branch: string | null;
        commit: string | null;
        configurationVersion: number | null;
        testSuiteWorkflowId: number | null;
        workflowName: string | null;
        githubRepoOwner: string | null;
        githubRepoName: string | null;
        githubWorkflowFile: string | null;
      } | null = null;
      let outlineSelections: Map<number, Set<number>> | undefined;

      if (run.executionMode === 'automated') {
        const captured = opts?.automationContext;
        if (captured) {
          caseIds = captured.testCaseIds;
          outlineSelections = new Map(
            captured.outlineSelections.map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
          );
          automationSnapshot = {
            branch: captured.branch,
            commit: captured.commit,
            configurationVersion: captured.configurationVersion,
            testSuiteWorkflowId: captured.workflowId,
            workflowName: captured.workflowName,
            githubRepoOwner: captured.repoOwner,
            githubRepoName: captured.repoName,
            githubWorkflowFile: captured.workflowPath,
          };
        } else {
          const config = await em.findOne(TestRunAutomationConfig, { where: { testRunId: runId } });
          if (!config) throw new BadRequestException('Automation configuration is missing for this test run');
          const workflow = config.testSuiteWorkflowId
            ? await em.findOne(TestSuiteWorkflow, { where: { id: config.testSuiteWorkflowId } })
            : null;
          const project = await em.findOne(Project, { where: { id: run.projectId } });
          const configured = await em.find(TestRunConfiguredTestCase, { where: { testRunId: runId } });
          caseIds = configured.map((item) => item.testCaseId);
          outlineSelections = new Map(
            (config.outlineSelections ?? []).map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
          );
          automationSnapshot = {
            branch: config.branch,
            commit: config.commit,
            configurationVersion: config.version,
            testSuiteWorkflowId: config.testSuiteWorkflowId,
            workflowName: workflow?.name ?? null,
            githubRepoOwner: project?.githubRepoOwner?.trim() || null,
            githubRepoName: workflow?.githubRepoName?.trim() || null,
            githubWorkflowFile: workflow ? this.normalizeWorkflowPath(workflow.workflowFile) : null,
          };
        }
      } else {
        const sourceItems = run.currentExecutionId
          ? await em.find(TestRunItem, { where: { testRunExecutionId: run.currentExecutionId } })
          : await em.find(TestRunItem, { where: { testRunId: runId } });
        // Items whose source was purged have no case left to snapshot; trashed
        // sources drop out below, so a new execution reflects the live suite.
        caseIds = [...new Set(sourceItems.map((item) => item.testCaseId).filter((id): id is number => id != null))];
      }

      if (!caseIds.length) throw new BadRequestException('At least one test case must be configured');

      const testCasesToValidate = caseIds.length
        ? await em.find(TestCase, { where: { id: In(caseIds) } })
        : [];
      const availableIds = new Set(testCasesToValidate.map((testCase) => testCase.id));
      const unavailableIds = caseIds.filter((id) => !availableIds.has(id));
      if (run.executionMode === 'automated' && unavailableIds.length) {
        // The scope was captured before these cases moved to Trash. Dispatching
        // the remainder would silently shrink the suite, so stop and let the
        // user review the run settings.
        throw new ConflictException({
          code: 'TEST_CASES_UNAVAILABLE',
          message: `Test cases were deleted while this build was being prepared: ${unavailableIds.join(', ')}. Review the run settings and try again.`,
          testCaseIds: unavailableIds,
        });
      }
      if (!testCasesToValidate.length) {
        throw new BadRequestException(
          'None of this run\'s test cases are available any more (deleted or in Trash). Restore them or add test cases before starting a new execution.',
        );
      }
      this.assertTestCasesRunnable(testCasesToValidate);

      const execution = await em.save(
        em.create(TestRunExecution, {
          testRunId: runId,
          executionIndex: nextIndex,
          status: run.executionMode === 'automated' ? 'created' : 'not_started',
          trigger,
          branch: automationSnapshot?.branch ?? run.branch ?? null,
          commit: automationSnapshot?.commit ?? run.commit ?? null,
          configurationVersion: automationSnapshot?.configurationVersion ?? null,
          testSuiteWorkflowId: automationSnapshot?.testSuiteWorkflowId ?? null,
          workflowName: automationSnapshot?.workflowName ?? null,
          githubRepoOwner: automationSnapshot?.githubRepoOwner ?? null,
          githubRepoName: automationSnapshot?.githubRepoName ?? null,
          githubWorkflowFile: automationSnapshot?.githubWorkflowFile ?? null,
          createdByUserId: actor.id ?? null,
        }),
      );
      const testCases = caseIds.length
        ? await em.find(TestCase, { where: { id: In(caseIds) }, relations: TEST_CASE_SNAPSHOT_RELATIONS })
        : [];

      const snapshots = testCases.map((tc) =>
        em.create(TestRunSnapshot, {
          testRunId: runId,
          testRunExecutionId: execution.id,
          testCaseId: tc.id,
          snapshotRefId: normalizeSourceRefId(tc.refId),
          snapshotTitle: tc.title,
          snapshotSteps: { rawContent: tc.content ?? '' },
          snapshotBackground: getSnapshotBackground(tc),
          snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
          snapshotFolderId: tc.folderId ?? null,
        }),
      );
      const savedSnapshots = snapshots.length ? await em.save(snapshots) : [];
      const snapshotByCaseId = new Map<number, TestRunSnapshot>(
        savedSnapshots
          .filter((snapshot) => snapshot.testCaseId != null)
          .map((snapshot) => [snapshot.testCaseId as number, snapshot]),
      );

      await this.saveExpandedItems(
        testCases,
        snapshotByCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        runId,
        execution.id,
        outlineSelections,
      );

      await em.update(TestRun, runId, {
        currentExecutionId: execution.id,
        status: execution.status,
        startedAt: null,
        finishedAt: null,
        callbackReceivedAt: null,
        githubRunId: null,
        githubWorkflowUrl: null,
        githubCheckRunId: null,
        githubActorUserId: null,
      });
      return execution.id;
    });

    const result = await this.findOne(runId);
    this.auditLog?.log('TestRun', runId, result.projectId, 'updated', actor, {
      action: 'execution_started',
      executionId: execId,
      executionIndex: result.currentExecution?.executionIndex ?? null,
      trigger,
    });
    return result;
  }

  async listExecutions(
    runId: number,
    query?: { page?: number; limit?: number; index?: number },
  ): Promise<{ data: TestRunExecution[]; meta: { page: number; limit: number; total: number; pages: number } }> {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);

    const page = query?.page ?? 1;
    const limit = Math.min(query?.limit ?? 5, 50);
    const skip = (page - 1) * limit;
    const where: FindOptionsWhere<TestRunExecution> = { testRunId: runId };
    if (query?.index != null) where.executionIndex = query.index;

    const [data, total] = await this.executionRepo.findAndCount({
      where,
      order: { executionIndex: 'DESC' },
      take: limit,
      skip,
    });
    for (const execution of data) {
      const items = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
      execution.summary = this.computeExecutionSummary(items);
    }
    await this.attachIngestDiagnostics(data);
    return { data, meta: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async findExecution(runId: number, executionId: number): Promise<TestRunExecution> {
    const run = await this.runRepo.findOne({ where: { id: runId }, select: ['id', 'projectId'] });
    if (!run) throw new NotFoundException(`Test run #${runId} not found`);
    const execution = await this.executionRepo.findOne({
      where: { id: executionId, testRunId: runId },
    });
    if (!execution) {
      throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
    }
    execution.items = await this.loadExecutionItems(execution.id);
    execution.summary = this.computeExecutionSummary(execution.items);
    await this.attachIngestDiagnostics([execution]);
    await this.attachIngestHistory([execution]);
    await this.attachExecutionPlan(execution, run.projectId);
    return execution;
  }

  /**
   * Resolves everything a workflow dispatch needs (credentials, repo, workflow,
   * branch) and fails with an actionable message on the first missing piece.
   */
  private async resolveGithubDispatchContext(
    run: TestRun,
    actor: AuditActor,
    execution?: TestRunExecution,
  ): Promise<GithubDispatchContext> {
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

    const config = execution
      ? null
      : await this.automationConfigRepo.findOne({ where: { testRunId: run.id }, relations: ['workflow'] });
    const automationConfig = config ?? await this.automationConfigRepo.findOne({
      where: { testRunId: run.id },
    });
    if (!execution && !config) {
      throw new BadRequestException('Automation configuration is missing for this test run');
    }

    const fallbackWorkflowId = execution?.testSuiteWorkflowId ?? config?.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
    const selectedWorkflow = fallbackWorkflowId
      ? await this.workflowRepo.findOne({ where: { id: fallbackWorkflowId, suiteId: suite.id } })
      : null;
    const repoName = (execution?.githubRepoName ?? selectedWorkflow?.githubRepoName)?.trim();
    if (!repoName) {
      throw new BadRequestException('Workflow GitHub repository is not configured');
    }

    const branch = (execution?.branch ?? config?.branch ?? selectedWorkflow?.defaultBranch ?? DEFAULT_GITHUB_BRANCH).trim();
    const workflowPath = this.normalizeWorkflowPath(execution?.githubWorkflowFile ?? selectedWorkflow?.workflowFile ?? '');
    if (!workflowPath) {
      throw new BadRequestException('Suite workflow file is required before dispatch');
    }

    const configuredRows = execution
      ? []
      : await this.configuredTestCaseRepo.find({ where: { testRunId: run.id }, order: { testCaseId: 'ASC' } });
    const executableItems = execution
      ? run.items.filter((item) => item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)))
      : [];
    const testCaseIds = execution
      ? [...new Set(executableItems.map((item) => item.testCaseId))]
      : configuredRows.map((item) => item.testCaseId);
    if (!testCaseIds.length) {
      throw new BadRequestException('At least one test case must be configured before dispatch');
    }
    const testCases = await this.testCaseRepo.find({ where: { id: In(testCaseIds) } });
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const testCaseRefs = execution
      ? this.resolveSelectedDispatchRefs(run.items)
      : testCaseIds
          .map((testCaseId) => testCaseById.get(testCaseId)?.refId?.trim())
          .filter((ref): ref is string => Boolean(ref));
    if (execution) {
      const executableCount = executableItems.length;
      if (executableCount === 0) {
        throw new BadRequestException('At least one executable scenario row is required before dispatch');
      }
      if (executableItems.some((item) => !item.tcRefId)) {
        throw new BadRequestException('Every executable test-run item must have a canonical tcRefId before dispatch');
      }
    } else if (testCaseRefs.length !== testCaseIds.length) {
      throw new BadRequestException('Every configured test case must have a reference ID before dispatch');
    }

    let jobPlanKey: string | null = null;
    let jobPlanYaml: string | null = null;
    if (execution?.jobPlanYaml && execution.jobPlanKey) {
      jobPlanKey = execution.jobPlanKey;
      jobPlanYaml = execution.jobPlanYaml;
    } else if (automationConfig?.executionLayout) {
      jobPlanKey = automationConfig.executionLayout.planKey.trim();
      if (!run.items.length) {
        throw new BadRequestException(
          'Test run items are required to compile execution layout refs before dispatch.',
        );
      }
      jobPlanYaml = this.compileExecutionLayoutDispatchYaml(
        automationConfig.executionLayout,
        branch,
        run.projectId,
        run.items,
      );
    } else if (!execution) {
      throw new BadRequestException(
        'Execution layout is required before dispatch. Configure phases and job groups on this test run.',
      );
    }

    return {
      suiteId: suite.id,
      githubToken,
      repoOwner: execution?.githubRepoOwner?.trim() || repoOwner,
      repoName,
      branch,
      commit: execution ? execution.commit : config?.commit ?? null,
      workflowPath,
      workflowId: execution?.testSuiteWorkflowId ?? selectedWorkflow?.id ?? null,
      workflowName: execution?.workflowName ?? selectedWorkflow?.name ?? null,
      configurationVersion: execution?.configurationVersion ?? config?.version ?? null,
      testCaseIds,
      testCaseRefs,
      outlineSelections: execution ? [] : config?.outlineSelections ?? [],
      jobPlanKey,
      jobPlanYaml,
    };
  }

  private resolveSelectedDispatchRefs(items: TestRunItem[]): string[] {
    const executable = items.filter((item) =>
      item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
    );
    const byCase = new Map<number, TestRunItem[]>();
    for (const item of executable) {
      const group = byCase.get(item.testCaseId) ?? [];
      group.push(item);
      byCase.set(item.testCaseId, group);
    }

    const refs: string[] = [];
    for (const group of byCase.values()) {
      const children = group.filter((item) => item.parentOutlineId != null && item.outlineIdx != null);
      if (!children.length) {
        const ref = group.find((item) => item.tcRefId)?.tcRefId;
        if (ref) refs.push(ref);
        continue;
      }

      refs.push(...children.map((item) => item.tcRefId).filter((ref): ref is string => Boolean(ref)));
    }
    return [...new Set(refs)];
  }

  /**
   * The index startNewExecution is about to claim. Read before the dispatch so
   * the workflow can be labelled with the execution it will report into; a lost
   * race only mislabels the GitHub run, it never affects stored data.
   */
  private async peekNextExecutionIndex(runId: number): Promise<number> {
    const raw = await this.executionRepo
      .createQueryBuilder('execution')
      .select('MAX(execution.executionIndex)', 'max')
      .where('execution.testRunId = :runId', { runId })
      .getRawOne<{ max: string | null }>();
    return (Number(raw?.max) || 0) + 1;
  }

  /**
   * True for an execution that exists but has never been dispatched — the empty
   * build every run is born with. Triggering GitHub on one of these must fill it
   * in rather than open a second build, or a brand-new run would jump to #2 with
   * #1 left permanently blank.
   */
  private isUntriggeredExecution(execution: TestRunExecution): boolean {
    return (
      (execution.status === 'created' || execution.status === 'not_started') &&
      !execution.startedAt &&
      !execution.githubRunId
    );
  }

  /**
   * Materialize the saved next-execution configuration into an untriggered
   * execution immediately before dispatch. Saving settings must not rewrite the
   * currently displayed execution, even when that execution is still pristine.
   */
  private async synchronizePristineAutomatedExecution(
    runId: number,
    captured?: GithubDispatchContext,
    outlineSelections?: Map<number, Set<number>>,
  ): Promise<void> {
    const run = await this.findOne(runId);
    const execution = run.currentExecution;
    if (run.executionMode !== 'automated' || !execution || !this.isUntriggeredExecution(execution)) return;

    const config = captured ? null : await this.automationConfigRepo.findOne({ where: { testRunId: runId } });
    if (!captured && !config) return;
    const workflowId = captured?.workflowId ?? config?.testSuiteWorkflowId ?? null;
    const workflow = workflowId
      ? await this.workflowRepo.findOne({ where: { id: workflowId } })
      : null;
    const project = captured ? null : await this.projectRepo.findOne({ where: { id: run.projectId } });
    const configuredIds = captured?.testCaseIds ?? (
      await this.configuredTestCaseRepo.find({ where: { testRunId: runId } })
    ).map((item) => item.testCaseId);
    outlineSelections ??= new Map(
      (captured?.outlineSelections ?? config?.outlineSelections ?? [])
        .map((selection) => [selection.testCaseId, new Set(selection.rowIndexes)]),
    );
    const testCases = await this.testCaseRepo.find({ where: { id: In(configuredIds) }, relations: TEST_CASE_SNAPSHOT_RELATIONS });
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
        githubWorkflowFile: captured?.workflowPath ?? (workflow ? this.normalizeWorkflowPath(workflow.workflowFile) : null),
      });
      await em.update(TestRun, run.id, {
        branch: captured?.branch ?? config!.branch,
        commit: captured ? captured.commit : config!.commit,
        testSuiteWorkflowId: workflowId,
      });
    });
    for (const storedName of obsoleteArtifactKeys) await this.storage.delete(storedName);
  }

  /** Label shown as the GitHub Actions run name, e.g. `Lan — Execution #2 (Run #56)`. */
  private buildGithubRunName(run: TestRun, executionIndex: number): string {
    const name = (run.name ?? '').trim().slice(0, 80) || `Test run #${run.id}`;
    return `${name} — Execution #${executionIndex} (Run #${run.id})`;
  }

  private buildGithubWorkflowUrl(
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

  /** POSTs the workflow_dispatch. Throws before anything is persisted if GitHub rejects it. */
  private async sendGithubDispatch(
    run: TestRun,
    ctx: GithubDispatchContext,
    executionIndex: number,
  ): Promise<void> {
    const testsaurusTestCases = ctx.testCaseRefs.join(',');
    const inputs: Record<string, string> = {
      testsaurusRunId: String(run.id),
      testsaurusRunName: this.buildGithubRunName(run, executionIndex),
      testsaurusProjectId: String(run.projectId),
      testsaurusSuiteId: String(ctx.suiteId),
      testsaurusTestCases,
      testsaurusExecutionId: String(ctx.executionId ?? run.currentExecutionId ?? ''),
    };
    if (ctx.jobPlanYaml && ctx.jobPlanKey) {
      inputs.testsaurusJobConfig = ctx.jobPlanYaml;
      inputs.testsaurusJobConfigKey = ctx.jobPlanKey;
    }
    const dispatchResponse = await fetch(
      `https://api.github.com/repos/${ctx.repoOwner}/${ctx.repoName}/actions/workflows/${encodeURIComponent(ctx.workflowPath)}/dispatches`,
      {
        method: 'POST',
        headers: this.githubService.headers(ctx.githubToken),
        body: JSON.stringify({
          ref: ctx.branch,
          inputs,
        }),
      },
    );
    if (!dispatchResponse.ok) {
      const errorText = await dispatchResponse.text();
      throw new BadRequestException(`GitHub workflow dispatch failed: ${errorText}`);
    }
  }

  private activeGithubBuildMessage(execution: Pick<TestRunExecution, 'executionIndex' | 'status'>): string {
    return `A GitHub build is already active for this test run (Build #${execution.executionIndex}, ${execution.status}). Wait for it to finish before starting another.`;
  }

  private async assertGithubBuildSlotAvailable(
    em: EntityManager,
    runId: number,
    ignoreExecutionId?: number,
  ): Promise<void> {
    const executions = await em.find(TestRunExecution, { where: { testRunId: runId } });
    const blocking = executions.find((execution) => executionOccupiesGithubBuildSlot(execution, ignoreExecutionId));
    if (blocking) throw new ConflictException(this.activeGithubBuildMessage(blocking));
  }

  private isExecutableFailure(item: TestRunItem): boolean {
    if (!item.tcRefId) return false;
    if (item.executionStatus !== 'failed' && item.executionStatus !== 'error') return false;
    if (item.parentOutlineId != null) return true;
    return !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
  }

  private async freezeExecutionForDispatch(
    runId: number,
    executionId: number,
    ctx: GithubDispatchContext,
    actor: AuditActor,
    trigger: TestRunExecutionTrigger = 'github',
  ): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const run = await em.findOne(TestRun, { where: { id: runId }, lock: { mode: 'pessimistic_write' } });
      if (!run) throw new NotFoundException(`Test run #${runId} not found`);
      const execution = await em.findOne(TestRunExecution, {
        where: { id: executionId, testRunId: runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!execution) throw new NotFoundException(`Execution #${executionId} not found for test run #${runId}`);
      await this.assertGithubBuildSlotAvailable(em, runId, execution.id);
      if (isActiveGithubBuildStatus(execution.status)) {
        throw new ConflictException(this.activeGithubBuildMessage(execution));
      }
      this.assertDraftExecution(execution);
      const items = await em.find(TestRunItem, { where: { testRunExecutionId: executionId, testRunId: runId } });
      const executableCount = items.filter((item) =>
        item.parentOutlineId != null || !/^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps)),
      ).length;
      if (executableCount === 0) {
        throw new BadRequestException('At least one selected executable scenario row is required before dispatch');
      }
      Object.assign(execution, {
        branch: ctx.branch,
        commit: ctx.commit,
        configurationVersion: ctx.configurationVersion,
        testSuiteWorkflowId: ctx.workflowId,
        workflowName: ctx.workflowName,
        githubRepoOwner: ctx.repoOwner,
        githubRepoName: ctx.repoName,
        githubWorkflowFile: ctx.workflowPath,
        jobPlanKey: ctx.jobPlanKey,
        jobPlanYaml: ctx.jobPlanYaml,
        trigger,
        status: 'pending',
        startedAt: new Date(),
        finishedAt: null,
        callbackReceivedAt: null,
        githubActorUserId: actor.id,
        githubDispatchAttempt: uuidv4(),
        githubRunId: null,
        githubWorkflowUrl: null,
      });
      await em.save(execution);
      await em.update(TestRun, runId, {
        status: execution.status,
        branch: execution.branch,
        commit: execution.commit,
        startedAt: execution.startedAt,
        finishedAt: null,
        callbackReceivedAt: null,
        githubRunId: null,
        githubWorkflowUrl: null,
        githubActorUserId: actor.id,
      });
    });
  }

  private async markDispatchFailed(runId: number, executionId: number): Promise<void> {
    await this.dataSource.transaction(async (em) => {
      const execution = await em.findOne(TestRunExecution, { where: { id: executionId, testRunId: runId } });
      if (!execution || execution.status !== 'pending') return;
      execution.status = 'failed';
      execution.finishedAt = new Date();
      await em.save(execution);
      await em.update(TestRun, runId, { status: 'failed', finishedAt: execution.finishedAt });
    });
  }

  /**
   * Marks the execution the dispatch is expected to report into. The correlated
   * githubRunId is what routes the eventual ingest back to THIS execution, so a
   * re-run of an older build does not land on the current one.
   */
  private async markExecutionDispatched(
    run: TestRun,
    execution: TestRunExecution,
    ctx: GithubDispatchContext,
    actor: AuditActor,
  ): Promise<void> {
    execution.branch = ctx.branch;
    execution.commit = ctx.commit;
    execution.configurationVersion = ctx.configurationVersion;
    execution.testSuiteWorkflowId = ctx.workflowId;
    execution.workflowName = ctx.workflowName;
    execution.githubRepoOwner = ctx.repoOwner;
    execution.githubRepoName = ctx.repoName;
    execution.githubWorkflowFile = ctx.workflowPath;
    execution.jobPlanKey = ctx.jobPlanKey;
    execution.jobPlanYaml = ctx.jobPlanYaml;
    execution.status = 'pending';
    execution.startedAt = new Date();
    execution.finishedAt = null;
    execution.callbackReceivedAt = null;
    execution.githubActorUserId = actor.id;
    // githubRunId/WorkflowUrl are filled in by the background correlation below;
    // a re-run must not inherit the previous build's ids in the meantime.
    execution.githubRunId = null;
    execution.githubWorkflowUrl = null;

    await this.executionRepo.save(execution);
    // No-ops for a historical execution — the run mirrors the current build only.
    await this.persistCurrentExecutionMirror(run, execution);

    // Correlation and the check-run are two more GitHub round trips. Kept off
    // the request path so the UI gets its new execution immediately; polling
    // picks the ids up. Retried because a just-dispatched run often is not
    // listed yet — which also made the old inline single-shot lookup miss.
    void this.correlateGithubRun(run.id, execution.id, ctx);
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

  private correlationStillOwnsExecution(
    execution: TestRunExecution,
    captured: { startedAtMs: number; dispatchAttempt: string | null },
  ): boolean {
    if (execution.githubRunId) return false;
    if (!execution.startedAt || execution.startedAt.getTime() !== captured.startedAtMs) return false;
    if (captured.dispatchAttempt && execution.githubDispatchAttempt !== captured.dispatchAttempt) return false;
    return execution.status !== 'created' && execution.status !== 'not_started';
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

  private async correlateGithubRun(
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
      if (freshRun) await this.persistCurrentExecutionMirror(freshRun, freshExecution);
    } catch (err) {
      // Best-effort: a later sync can look again. Ingest still requires a GitHub run id or execution id.
      this.logger.warn(
        `correlateGithubRun run#${runId} execution#${executionId} failed — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * Dispatches the workflow as a NEW execution of the SAME run: previous builds
   * are retained as history instead of being overwritten in place.
   */
  async dispatchToGithub(
    id: number,
    actor: AuditActor = { id: null, sub: null },
    opts?: { trigger?: TestRunExecutionTrigger },
  ): Promise<TestRun> {
    const trigger = opts?.trigger ?? 'github';
    let run = await this.findOne(id);
    let ctx = await this.resolveGithubDispatchContext(run, actor);

    // A run that has never been triggered already owns an empty execution #1 —
    // dispatch into it instead of stranding it behind a fresh #2.
    const pristine = run.currentExecution;
    const reuseExisting = !!pristine && this.isUntriggeredExecution(pristine);

    const before = snapshotTestRun(run);
    if (reuseExisting) {
      await this.synchronizePristineAutomatedExecution(id, ctx);
      run = await this.findOne(id);
      ctx = await this.resolveGithubDispatchContext(run, actor, run.currentExecution!);
    } else {
      run = await this.startNewExecution(id, actor, { trigger, automationContext: ctx });
      ctx = await this.resolveGithubDispatchContext(run, actor, run.currentExecution);
    }
    const execution = run.currentExecution!;
    if (reuseExisting) execution.trigger = trigger;
    await this.freezeExecutionForDispatch(id, execution.id, ctx, actor, trigger);
    ctx.executionId = execution.id;
    try {
      await this.sendGithubDispatch(run, ctx, execution.executionIndex);
    } catch (error) {
      // A GitHub HTTP rejection did not start a workflow, so the slot can be
      // released. A network error may have been accepted upstream; keep the
      // reservation so a retry cannot dispatch a second build.
      if (error instanceof BadRequestException) {
        await this.markDispatchFailed(id, execution.id);
      }
      throw error;
    }
    void this.correlateGithubRun(id, execution.id, ctx);
    const dispatchedRun = await this.findOne(id);

    const updated = await this.findOne(run.id);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_dispatch',
      before,
      after,
      changes: computeDiff(before, after),
      executionIndex: execution.executionIndex,
      // Distinguishes "filled in the run's first, empty build" from "opened a
      // new one", which is otherwise invisible in the log.
      reusedExecution: reuseExisting,
      configurationVersion: ctx.configurationVersion,
      github: {
        repoOwner: ctx.repoOwner,
        repoName: ctx.repoName,
        branch: ctx.branch,
        workflowPath: ctx.workflowPath,
      },
    });
    return updated;
  }

  /** Retry only current failures via GitHub's native failed-jobs rerun API. */
  async rerunGithubBuild(
    id: number,
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRun> {
    const run = await this.findOne(id, executionId);
    const execution = run.currentExecution;
    if (!execution) {
      throw new BadRequestException('Test run has no execution to re-run');
    }
    if (execution.id !== run.currentExecutionId) throw new BadRequestException('Only the current build can retry failures');
    if (!execution.commit || !execution.jobPlanYaml) {
      throw new BadRequestException('This build has no saved plan or source revision. Start a new build before retrying failures.');
    }
    if (!execution.githubRunId) {
      throw new BadRequestException('This build is not linked to a GitHub workflow run yet. Trigger a build or wait for correlation.');
    }
    const failedCount = run.items.filter((item) => this.isExecutableFailure(item)).length;
    if (!failedCount) throw new BadRequestException('No failed scenarios to retry');
    const ctx = await this.resolveGithubDispatchContext(run, actor, execution);
    const githubRun = await this.githubService.getWorkflowRun(
      ctx.repoOwner,
      ctx.repoName,
      ctx.githubToken,
      execution.githubRunId,
    );
    if (['queued', 'in_progress', 'waiting', 'requested', 'pending'].includes(githubRun.status)) {
      throw new BadRequestException('GitHub workflow run is still in progress');
    }
    const before = snapshotTestRun(run);
    const previousStatus = execution.status;
    const previousFinishedAt = execution.finishedAt;
    await this.dataSource.transaction(async (em) => {
      const lockedRun = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!lockedRun) throw new NotFoundException(`Test run #${id} not found`);
      await this.assertGithubBuildSlotAvailable(em, id);
      const lockedExecution = await em.findOne(TestRunExecution, {
        where: { id: execution.id, testRunId: id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedExecution) throw new NotFoundException(`Execution #${execution.id} not found for test run #${id}`);
      if (isActiveGithubBuildStatus(lockedExecution.status)) {
        throw new ConflictException(this.activeGithubBuildMessage(lockedExecution));
      }
      lockedExecution.status = 'running';
      lockedExecution.finishedAt = null;
      await em.save(lockedExecution);
      execution.status = 'running';
      execution.finishedAt = null;
      await em.update(TestRun, id, { status: 'running', finishedAt: null });
    });
    try {
      await this.githubService.rerunFailedJobs(
        ctx.repoOwner,
        ctx.repoName,
        ctx.githubToken,
        execution.githubRunId,
      );
    } catch (error) {
      // A GitHub HTTP rejection did not start the rerun, so the previous
      // terminal status can come back. A network error may have been accepted;
      // keep the running reservation so a retry cannot start a second one.
      if (error instanceof HttpException) {
        await this.restoreExecutionAfterGithubRejection(run, execution, previousStatus, previousFinishedAt);
      }
      throw error;
    }

    await this.executionRepo.save(execution);
    await this.persistCurrentExecutionMirror(run, execution);

    const updated = await this.findOne(run.id, executionId);
    const after = snapshotTestRun(updated);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_rerun',
      before,
      after,
      changes: computeDiff(before, after),
      executionIndex: execution.executionIndex,
      configurationVersion: execution.configurationVersion,
      github: {
        repoOwner: ctx.repoOwner,
        repoName: ctx.repoName,
        branch: ctx.branch,
        workflowPath: ctx.workflowPath,
      },
    });
    return updated;
  }

  private async findActiveGithubExecution(runId: number): Promise<TestRunExecution | null> {
    const executions = await this.executionRepo.find({ where: { testRunId: runId } });
    return executions.find((execution) => isActiveGithubBuildStatus(execution.status)) ?? null;
  }

  /** Asks GitHub to cancel the active linked workflow run and holds the build slot until it confirms. */
  async stopGithubBuild(
    id: number,
    actor: AuditActor = { id: null, sub: null },
  ): Promise<TestRun> {
    const active = await this.findActiveGithubExecution(id);
    if (!active) throw new BadRequestException('No GitHub build is active for this test run');
    if (!active.githubRunId || !active.githubRepoOwner || !active.githubRepoName) {
      throw new BadRequestException('This build is not linked to a GitHub workflow run yet. Wait for the workflow link before stopping.');
    }
    if (!actor.id) throw new BadRequestException('Authenticated user is required to stop a GitHub build');
    const githubToken = await this.usersService.resolveGithubToken(actor.id);
    if (!githubToken) {
      throw new BadRequestException('GitHub Personal Access Token is not configured. Set it in Settings → Integrations.');
    }

    const previousStatus = active.status;
    const previousFinishedAt = active.finishedAt;
    let sendCancel = false;
    if (previousStatus !== 'stopping') {
      await this.dataSource.transaction(async (em) => {
        const lockedRun = await em.findOne(TestRun, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!lockedRun) throw new NotFoundException(`Test run #${id} not found`);
        const locked = await em.findOne(TestRunExecution, {
          where: { id: active.id, testRunId: id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!locked || !isActiveGithubBuildStatus(locked.status)) {
          throw new ConflictException('No GitHub build is active for this test run');
        }
        if (locked.status === 'stopping') return;
        locked.status = 'stopping';
        await em.save(locked);
        sendCancel = true;
        if (lockedRun.currentExecutionId === locked.id) {
          await em.update(TestRun, id, { status: 'stopping' });
        }
      });
    }

    if (!sendCancel) {
      return this.syncGithubBuild(id, actor);
    }

    try {
      await this.githubService.cancelWorkflowRun(
        active.githubRepoOwner,
        active.githubRepoName,
        githubToken,
        active.githubRunId,
      );
    } catch (error) {
      if (previousStatus !== 'stopping') {
        const run = await this.runRepo.findOne({ where: { id } });
        if (run) {
          await this.restoreExecutionAfterGithubRejection(run, active, previousStatus, previousFinishedAt);
        } else {
          active.status = previousStatus;
          active.finishedAt = previousFinishedAt;
          await this.executionRepo.save(active);
        }
      }
      throw error;
    }

    const before = await this.findOne(id);
    const updated = await this.syncGithubBuild(id, actor);
    this.auditLog?.log('TestRun', updated.id, updated.projectId, 'updated', actor, {
      action: 'github_stop',
      before: snapshotTestRun(before),
      after: snapshotTestRun(updated),
      changes: computeDiff(snapshotTestRun(before), snapshotTestRun(updated)),
      executionIndex: active.executionIndex,
      githubRunId: active.githubRunId,
    });
    return updated;
  }

  private async restoreExecutionAfterGithubRejection(
    run: TestRun,
    execution: TestRunExecution,
    previousStatus: TestRunExecution['status'],
    previousFinishedAt: Date | null,
  ): Promise<void> {
    execution.status = previousStatus;
    execution.finishedAt = previousFinishedAt;
    await this.executionRepo.save(execution);
    await this.persistCurrentExecutionMirror(run, execution);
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
      return this.findOne(id);
    }
    if (!active?.githubRunId || !active.githubRepoOwner || !active.githubRepoName) {
      const run = await this.findOne(id);
      const current = run.currentExecution;
      if (current && !current.githubRunId && current.startedAt) {
        await this.recoverMissingGithubWorkflowLink(id, current, actor);
        return this.findOne(id);
      }
      return run;
    }
    const tokenOwnerId = actor.id ?? active.githubActorUserId;
    if (!tokenOwnerId) return this.findOne(id);
    let githubToken: string | null = null;
    try {
      githubToken = await this.usersService.resolveGithubToken(tokenOwnerId);
    } catch {
      return this.findOne(id);
    }
    if (!githubToken) return this.findOne(id);

    let workflow: { status: string; conclusion: string | null };
    try {
      workflow = await this.githubService.getWorkflowRun(
        active.githubRepoOwner,
        active.githubRepoName,
        githubToken,
        active.githubRunId,
      );
    } catch {
      return this.findOne(id);
    }

    const previousStatus = active.status;
    const nextStatus = this.githubWorkflowTerminalStatus(previousStatus, workflow.status, workflow.conclusion);
    if (!nextStatus) return this.findOne(id);

    active.status = nextStatus;
    active.finishedAt = new Date();
    await this.executionRepo.save(active);
    const run = await this.runRepo.findOne({ where: { id } });
    if (run) await this.persistCurrentExecutionMirror(run, active);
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
    return this.findOne(id);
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

  async ingestGithubJunitFile(
    dto: IngestTestRunResultsDto,
    file: Express.Multer.File,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    if (this.isZipIngestFile(file)) {
      const digest = dto.sourceDigest ?? createHash('sha256').update(file.buffer).digest('hex');
      if (dto.sourceDigest && dto.sourceDigest !== digest) throw new BadRequestException('Report digest mismatch');
      dto = { ...dto, sourceDigest: digest };
      if (dto.executionId && dto.githubRunAttempt) {
        const rawKey = this.buildRawIngestArtifactKey(dto.runId, dto.executionId, dto.githubRunAttempt, digest);
        await this.storage.upload(file.buffer, rawKey, 'application/zip');
        dto = { ...dto, qaReportsArtifact: rawKey };
      }
      return this.completeGithubZipIngest(dto, await this.parseReportsZip(file.buffer), idempotencyKeyHeader, file.buffer);
    }
    return this.ingestJunitXmlFile(
      dto,
      file,
      (nextDto, nextIdempotencyKey) => this.ingestGithubResults(nextDto, nextIdempotencyKey),
      'GitHub ingest file must be a JUnit XML report or a reports zip',
      idempotencyKeyHeader,
    );
  }

  async ingestGithubQaArtifact(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    return this.ingestQaArtifact(dto, idempotencyKeyHeader);
  }


  async ingestGithubResults(
    dto: IngestTestRunResultsDto,
    idempotencyKeyHeader?: string,
  ): Promise<TestRun> {
    const finalized = await this.finalizeGithubResults(dto, idempotencyKeyHeader);
    if (finalized.prepared.existingRun) {
      return finalized.run;
    }
    await this.persistIngestRecord(finalized.prepared, finalized.run.id);
    if (finalized.prepared.execution) {
      void this.testRunReports?.markUnavailable(
        finalized.prepared.execution.id,
        'This build has no Allure results.',
      );
    }
    await this.dispatchIngestNotification(finalized);
    return this.findOne(finalized.run.id);
  }

  private async dispatchIngestNotification(finalized: FinalizedAutomatedIngest): Promise<void> {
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

  private async resolveAttemptRepo(
    run: TestRun,
    execution: TestRunExecution,
  ): Promise<{ owner: string; name: string } | null> {
    let repoOwner = execution.githubRepoOwner?.trim() || '';
    let repoName = execution.githubRepoName?.trim() || '';
    if (!repoOwner) {
      const project = await this.projectRepo.findOne({ where: { id: run.projectId } });
      repoOwner = project?.githubRepoOwner?.trim() || '';
    }
    if (!repoName) {
      const fallbackWorkflowId = execution.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
      const workflow = fallbackWorkflowId
        ? await this.workflowRepo.findOne({ where: { id: fallbackWorkflowId } })
        : null;
      repoName = workflow?.githubRepoName?.trim() || '';
    }
    if (!repoOwner || !repoName) return null;
    return { owner: repoOwner, name: repoName };
  }

  private async finalizeGithubResults(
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
        ?? this.buildGithubWorkflowUrl(execution.githubRepoOwner, execution.githubRepoName, dto.githubRunId)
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
    await this.persistCurrentExecutionMirror(run, execution);
    return { run, prepared };
  }

  async updateItem(
    id: number,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItem> {
    const item = await this.itemRepo.findOne({
      where: { id },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
      withDeleted: true,
    });
    if (!item) throw new NotFoundException(`Test run item #${id} not found`);

    const result = await this.applyItemUpdate(item, dto, actor, auth);
    return result.item;
  }

  async resolveExecutableItemByTcRefId(
    testRunId: number,
    executionId: number,
    rawTcRefId: string,
  ): Promise<TestRunItem> {
    let tcRefId: string;
    try {
      tcRefId = normalizeTcRefId(rawTcRefId);
    } catch (error) {
      if (error instanceof InvalidTestCaseReferenceError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const item = await this.itemRepo.findOne({
      where: {
        testRunId,
        testRunExecutionId: executionId,
        tcRefId,
      },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
      withDeleted: true,
    });
    if (!item) {
      throw new NotFoundException(
        `Executable item ${tcRefId} was not selected for test run #${testRunId}, execution #${executionId}`,
      );
    }
    return item;
  }

  async updateItemInRun(
    testRunId: number,
    itemId: number,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItemUpdateResult> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId, testRunId },
      relations: ['artifacts', 'testCase', 'testCase.folder'],
      withDeleted: true,
    });
    if (!item) {
      throw new NotFoundException(`Test run item #${itemId} not found for run #${testRunId}`);
    }

    return this.applyItemUpdate(item, dto, actor, auth);
  }

  async updateItemByTcRefId(
    testRunId: number,
    executionId: number,
    tcRefId: string,
    dto: UpdateTestRunItemDto,
    actor: AuditActor = { id: null, sub: null },
    auth: ItemUpdateAuthContext = JWT_ITEM_UPDATE_CONTEXT,
  ): Promise<TestRunItemUpdateResult> {
    const item = await this.resolveExecutableItemByTcRefId(testRunId, executionId, tcRefId);
    return this.applyItemUpdate(item, dto, actor, auth);
  }

  private async applyItemUpdate(
    item: TestRunItem,
    dto: UpdateTestRunItemDto,
    actor: AuditActor,
    auth: ItemUpdateAuthContext,
  ): Promise<TestRunItemUpdateResult> {
    // Automated results are pipeline-owned. API keys may report one selected
    // executable outline child; JWT users retain triage-only access. Structural
    // parents are always derived, including for API-key callers.
    const parentRun = await this.runRepo.findOne({ where: { id: item.testRunId } });
    if (parentRun?.executionMode === 'automated') {
      const attempted = RESULT_FIELDS.filter((field) => dto[field] !== undefined);
      if (attempted.length > 0) {
        if (!auth.isApiKey) {
          throw new ForbiddenException(
            `Test results on an automated run are set by the pipeline and cannot be edited manually (attempted: ${attempted.join(', ')})`,
          );
        }
        if (item.parentOutlineId == null || item.outlineIdx == null || item.tcRefId == null) {
          throw new BadRequestException('Automated result writes are only allowed for selected outline child items');
        }
      }
    }

    if (dto.stepStatuses !== undefined && dto.stepStatuses !== null) {
      if (Array.isArray(dto.stepStatuses)) {
        if (!dto.stepStatuses.every(isStepStatusRecord)) {
          throw new BadRequestException('stepStatuses must be an array of step status records');
        }
        item.stepStatuses = dto.stepStatuses as StepStatus[];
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
        item.stepStatuses = parsed as StepStatus[];
      }
    }

    const before = snapshotTestRunItem(item);

    if (dto.executionStatus !== undefined) {
      item.executionStatus = dto.executionStatus;
      const isOutlineParent = item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
      if (isOutlineParent) {
        const children = await this.itemRepo.find({ where: { parentOutlineId: item.id } });
        if (!children.length) throw new BadRequestException('An empty Scenario Outline parent cannot be executed');
        for (const child of children) child.executionStatus = dto.executionStatus;
        await this.itemRepo.save(children);
      }
    }

    if (dto.assignedTo !== undefined) item.assignedTo = dto.assignedTo;
    if (dto.notes !== undefined) item.notes = dto.notes;
    let saved = await this.itemRepo.save(item);
    if (saved.parentOutlineId != null) {
      const siblings = await this.itemRepo.find({ where: { parentOutlineId: saved.parentOutlineId } });
      const parent = await this.itemRepo.findOne({ where: { id: saved.parentOutlineId } });
      if (parent) {
        parent.executionStatus = deriveOutlineParentStatus(siblings);
        await this.itemRepo.save(parent);
      }
    }

    const run = await this.runRepo.findOne({ where: { id: saved.testRunId } });
    const execution = saved.testRunExecutionId
      ? await this.executionRepo.findOne({ where: { id: saved.testRunExecutionId } })
      : null;
    let executionItems: TestRunItem[] = [];
    if (execution) {
      executionItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
      if (run) {
        await this.reconcileManualExecutionState(run, execution, executionItems);
      }
    } else if (run) {
      executionItems = await this.itemRepo.find({ where: { testRunId: run.id } });
    }

    const after = snapshotTestRunItem(saved);
    const changes = computeDiff(before, after);
    if (Object.keys(changes).length > 0) {
      // A purged source leaves item.testCase null; the run still knows its project.
      const projectId = run?.projectId ?? item.testCase?.projectId ?? 0;
      this.auditLog?.log('TestRunItem', saved.id, projectId, 'updated', actor, { before, after, changes });
    }
    const summary = this.computeExecutionSummary(executionItems.length ? executionItems : [saved]);
    return {
      item: saved,
      run: {
        id: run?.id ?? saved.testRunId,
        status: run?.status ?? 'not_started',
        startedAt: run?.startedAt ?? null,
        finishedAt: run?.finishedAt ?? null,
        summary,
      },
      execution: execution
        ? {
            id: execution.id,
            executionIndex: execution.executionIndex,
            status: execution.status,
            startedAt: execution.startedAt,
            finishedAt: execution.finishedAt,
            summary,
          }
        : undefined,
    };
  }

  private computeExecutionSummary(items: TestRunItem[]): TestRunExecutionSummary {
    const byExecutionStatus: Record<string, number> = {};
    let total = 0;
    for (const item of items) {
      const isOutlineParent = item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
      if (isOutlineParent) continue;
      total += 1;
      byExecutionStatus[item.executionStatus] = (byExecutionStatus[item.executionStatus] ?? 0) + 1;
    }
    const executed = total - (byExecutionStatus.not_executed ?? 0);
    return { total, executed, byExecutionStatus };
  }

  private deriveManualRunStatus(items: TestRunItem[]): TestRun['status'] {
    const leaves = items.filter((item) => !(item.parentOutlineId == null && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps))));
    if (!leaves.length) return 'not_started';
    const notExecutedCount = leaves.filter((entry) => entry.executionStatus === 'not_executed').length;
    if (notExecutedCount === leaves.length) return 'not_started';
    if (notExecutedCount === 0) return 'completed';
    return 'in_progress';
  }

  /**
   * Manual runs derive their status from item results — per execution. Writes
   * to the execution row and mirrors onto the run only when the execution is
   * the run's current one (edits to historical builds must not move the run).
   */
  private async reconcileManualExecutionState(
    run: TestRun,
    execution: TestRunExecution,
    items: TestRunItem[],
  ): Promise<void> {
    if (run.executionMode !== 'manual') return;

    const nextStatus = this.deriveManualRunStatus(items);
    const now = new Date();
    const beforeStatus = execution.status;
    const beforeStartedAt = execution.startedAt;
    const beforeFinishedAt = execution.finishedAt;

    if (nextStatus === 'not_started') {
      execution.startedAt = null;
      execution.finishedAt = null;
    } else if (nextStatus === 'in_progress') {
      execution.startedAt = execution.startedAt ?? now;
      execution.finishedAt = null;
    } else if (nextStatus === 'completed') {
      execution.startedAt = execution.startedAt ?? now;
      execution.finishedAt = now;
    }

    if (execution.status !== nextStatus) {
      execution.status = nextStatus;
    }

    const changed =
      execution.status !== beforeStatus ||
      execution.startedAt?.getTime() !== beforeStartedAt?.getTime() ||
      execution.finishedAt?.getTime() !== beforeFinishedAt?.getTime();

    if (changed) {
      await this.executionRepo.save(execution);
      await this.persistCurrentExecutionMirror(run, execution);
    }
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
    const project = await this.projectRepo.findOne({ where: { id: run.projectId } });
    const repoOwner = execution.githubRepoOwner?.trim() || project?.githubRepoOwner?.trim();
    if (!repoOwner) {
      return;
    }
    const fallbackWorkflowId = execution.testSuiteWorkflowId ?? run.testSuiteWorkflowId;
    const workflow = fallbackWorkflowId
      ? await this.workflowRepo.findOne({ where: { id: fallbackWorkflowId } })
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
    const check = await this.createOrUpdateGithubCheck(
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

  private async createOrUpdateGithubCheck(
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
      ? `https://api.github.com/repos/${target.owner}/${target.repo}/check-runs/${existingCheckRunId}`
      : `https://api.github.com/repos/${target.owner}/${target.repo}/check-runs`;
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

  private normalizeWorkflowPath(path: string): string {
    const value = path.trim().replace(/^\/+/, '');
    if (!value) return '';
    if (value.startsWith('.github/workflows/')) return value;
    return `.github/workflows/${value}`;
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
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${encodeURIComponent(workflowPath)}/runs?event=workflow_dispatch&branch=${encodeURIComponent(branch)}&per_page=${GITHUB_RUN_LIST_PAGE_SIZE}&page=${page}`,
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

  async uploadArtifact(
    itemId: number,
    file: Express.Multer.File,
    key: string,
    stepIndex: number | null = null,
  ): Promise<TestRunArtifact> {
    assertAllowedArtifactUpload(file);
    const item = await this.itemRepo.findOne({ where: { id: itemId } });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    // Record the MIME type our own policy assigns to this extension, not the
    // one the client declared — so the stored row matches what the serve route
    // will actually send.
    const mimeType = canonicalArtifactMimeType(file.originalname) ?? 'application/octet-stream';
    this.logger.log(
      `Uploading artifact itemId=${itemId} key="${key}" originalName="${file.originalname}" size=${file.size} declaredMimeType="${file.mimetype}" storedMimeType="${mimeType}" stepIndex=${stepIndex ?? 'null'}`,
    );
    await this.storage.upload(file.buffer, key, mimeType);

    const artifact = this.artifactRepo.create({
      testRunItemId: itemId,
      testRunIngestId: null,
      originalName: file.originalname,
      storedName: key,
      mimeType,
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

    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'testCase', 'testCase.folder', 'artifacts'],
      withDeleted: true,
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    const creds = { token: jiraCreds.token, userEmail: jiraCreds.userEmail };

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

    const isCloud = (this.jira?.systemBaseUrl ?? '').includes('.atlassian.net');
    const commentBody = isCloud
      ? this.jira!.buildAdfComment(item, jiraAttachments, dto.commentBody)
      : this.jira!.buildTextComment(item, jiraAttachments, dto.commentBody);

    const { commentId } = await this.jira!.postComment(dto.ticketId, commentBody, creds);

    item.jiraTicketId = dto.ticketId;
    item.jiraCommentId = commentId;
    item.jiraPostedAt = new Date();

    return this.itemRepo.save(item);
  }

  /**
   * The filename offered to the browser when an artifact is downloaded. Falls
   * back to the stored key for objects with no artifact row (the bucket also
   * holds files written by other flows).
   */
  async resolveArtifactDownloadName(storedKey: string): Promise<string> {
    const canonical = canonicalArtifactStorageKey(storedKey);
    const artifact = await this.artifactRepo.findOne({ where: { storedName: canonical } });
    return artifact?.originalName || storedKey.split('/').pop() || 'download';
  }

  async deleteArtifact(id: number): Promise<void> {
    const artifact = await this.artifactRepo.findOne({ where: { id } });
    if (!artifact) throw new NotFoundException(`Artifact #${id} not found`);
    await this.storage.delete(artifact.storedName);
    await this.artifactRepo.remove(artifact);
  }

  async addItems(
    testRunId: number,
    testCaseIds: number[],
    actor: AuditActor = { id: null, sub: null },
    executionId?: number,
  ): Promise<TestRunItem[]> {
    if (!testCaseIds || testCaseIds.length === 0) {
      throw new BadRequestException('At least one test case must be provided');
    }
    const run = await this.findOne(testRunId, executionId);
    const execution = run.currentExecution ?? null;
    if (run.executionMode === 'automated') {
      throw new BadRequestException('Automated test-case membership is configured for the next execution and cannot modify execution history');
    }
    
    // Check if test cases exist and belong to the same project
    const testCases = await this.testCaseRepo.find({ where: { id: In(testCaseIds) }, relations: TEST_CASE_SNAPSHOT_RELATIONS });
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

    this.assertTestCasesRunnable(newTestCases);

    if (!execution) throw new BadRequestException('Test run has no execution to receive items');

    const savedItems = await this.dataSource.transaction(async (em) => {
      const snapshots = await em.save(newTestCases.map((tc) => em.create(TestRunSnapshot, {
        testRunId: run.id,
        testRunExecutionId: execution.id,
        testCaseId: tc.id,
        snapshotRefId: normalizeSourceRefId(tc.refId),
        snapshotTitle: tc.title,
        snapshotSteps: { rawContent: tc.content ?? '' },
        snapshotBackground: getSnapshotBackground(tc),
        snapshotTags: (tc.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name, color: tag.color })),
        snapshotFolderId: tc.folderId ?? null,
      })));
      const snapshotsByCaseId = new Map(
        snapshots.filter((snapshot) => snapshot.testCaseId != null).map((snapshot) => [snapshot.testCaseId!, snapshot]),
      );
      return this.saveExpandedItems(
        newTestCases,
        snapshotsByCaseId,
        (data) => em.create(TestRunItem, data as Partial<TestRunItem>),
        (data) => em.save(data),
        (data) => em.save(data),
        run.id,
        execution.id,
      );
    });

    const executionItems = await this.itemRepo.find({ where: { testRunExecutionId: execution.id } });
    await this.reconcileManualExecutionState(run, execution, executionItems);
    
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
      withDeleted: true,
    });

    return refreshedItems;
  }

  async removeItem(itemId: number, actor: AuditActor = { id: null, sub: null }): Promise<void> {
    const item = await this.itemRepo.findOne({
      where: { id: itemId },
      relations: ['testRun', 'artifacts'],
    });
    if (!item) throw new NotFoundException(`Test run item #${itemId} not found`);

    if (item.testRun.executionMode === 'automated') {
      throw new BadRequestException('Automated execution history cannot be changed; edit the next-execution configuration instead');
    }
    const isOutlineParent = item.parentOutlineId == null
      && /^\s*Scenario Outline\s*:/im.test(extractRawContent(item.snapshotSteps));
    if (isOutlineParent || item.parentOutlineId != null) {
      throw new BadRequestException(
        'Scenario Outline parents and rows cannot be removed individually from a manual execution',
      );
    }

    const { testRunId, testCaseId } = item;
    const projectId = item.testRun.projectId;

    const executionId = item.testRunExecutionId;
    for (const artifact of item.artifacts) {
      await this.storage.delete(artifact.storedName);
    }
    await this.itemRepo.remove(item);
    if (executionId) {
      const execution = await this.executionRepo.findOne({ where: { id: executionId } });
      if (execution) {
        const remainingItems = await this.itemRepo.find({ where: { testRunExecutionId: executionId } });
        await this.reconcileManualExecutionState(item.testRun, execution, remainingItems);
      }
    }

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
