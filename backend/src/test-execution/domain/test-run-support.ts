import { ExecutionStatus, type TestRunIngestDiagnostics } from '@testsaurus/shared';
import { ExecutionTestDefinition } from '../../test-management/public/execution-catalog.types';
import { expandScenarioOutline } from '../../test-management/public/gherkin';
import { IngestTestResultDto } from '../../test-runs/dto/ingest-test-run-results.dto';
import { UpdateTestRunItemDto } from '../../test-runs/dto/update-test-run-item.dto';
import { TestRunExecution } from './test-run-execution.entity';
import { TestRunItem } from './test-run-item.entity';
import { TestRun } from './test-run.entity';

export type NormalizedIngestResult = {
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

export type AllureStepEvidence = {
  name: string;
  status: string;
  message?: string;
  trace?: string;
  path: string[];
};

export type TestRunExecutionSummary = {
  total: number;
  executed: number;
  byExecutionStatus: Record<string, number>;
};

export type TestRunItemUpdateResult = {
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

export type ItemUpdateAuthContext = {
  isApiKey: boolean;
};

export const JWT_ITEM_UPDATE_CONTEXT: ItemUpdateAuthContext = { isApiKey: false };

export const TERMINAL_OUTLINE_STATUSES = new Set<ExecutionStatus>([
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

export function countExecutableScenarios(testCases: Array<Pick<ExecutionTestDefinition, 'content'>>): number {
  return testCases.reduce((total, testCase) => {
    const expanded = expandScenarioOutline(testCase.content ?? '');
    return total + (expanded ? expanded.rows.length : 1);
  }, 0);
}

// A workflow run is rarely listed the instant the dispatch returns, so the
// correlation retries instead of giving up after one look.
export const GITHUB_CORRELATION_ATTEMPTS = 8;
export const GITHUB_RUN_LIST_PAGE_SIZE = 100;
export const GITHUB_RUN_LIST_MAX_PAGES = 3;
export const GITHUB_CORRELATION_DELAY_MS = 2_000;

export type GithubDispatchContext = {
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

export type PreparedAutomatedIngest = {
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

export type FinalizedAutomatedIngest = {
  run: TestRun;
  prepared: PreparedAutomatedIngest;
};

export type AllureAttachmentTask = {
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

export type ParsedReportsZip = {
  junitResults: NormalizedIngestResult[];
  allureResults: NormalizedIngestResult[];
  allureTasks: AllureAttachmentTask[];
  zipByBasename: Map<string, ZipFileEntry>;
};

export function allureStepStatus(status: string): 'passed' | 'failed' | 'skipped' | 'error' | null {
  switch (status.toLowerCase()) {
    case 'passed': return 'passed';
    case 'failed':
    case 'broken': return 'failed'; // Allure uses broken for an execution error; it is still a failing step.
    case 'skipped': return 'skipped';
    case 'unknown': return 'error'; // Unknown is visible as an error and never presented as success.
    default: return null;
  }
}

export type ArtifactCapableIngestDto = {
  runId: number;
  idempotencyKey?: string;
  results?: IngestTestResultDto[];
  unmatchedTitles?: string[];
  qaReportsArtifact?: string;
};

export type ZipFileEntry = {
  dir: boolean;
  async(type: 'nodebuffer'): Promise<Buffer>;
};

export const RUN_STATUS_TRANSITIONS: Partial<Record<TestRun['status'], TestRun['status'][]>> = {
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

export function snapshotTestRun(run: TestRun): Record<string, any> {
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

export function snapshotTestRunItem(item: TestRunItem): Record<string, any> {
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

export function getSnapshotBackground(testCase: ExecutionTestDefinition): string | null {
  let folder = testCase.folder;
  while (folder) {
    if (typeof folder.background === 'string' && folder.background.trim()) return folder.background;
    folder = folder.parent;
  }
  return null;
}

export function isStepStatusRecord(value: unknown): value is { index: number; status: string } {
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
export const RESULT_FIELDS = [
  'executionStatus',
  'stepStatuses',
] as const satisfies readonly (keyof UpdateTestRunItemDto)[];
