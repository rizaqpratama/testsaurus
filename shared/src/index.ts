import type { ExecutionLayout, ExecutionPlanSummary } from './job-plan';
export type { ReviewQueue, ReviewQuery, ReviewRun, ReviewCase, ReviewCaseResponse, ReviewInvalidGherkinCase, ReviewInvalidGherkinResponse, ReviewPromotionResult, ReviewPromotionResponse } from './review';
export { toReportOutcome } from './test-run-reports';
export type {
  AllureReportOutcome,
  TestRunReportGenerationStatus,
  TestRunReportScenarioMappingState,
  TestRunReportTreeView,
  TestRunReportStatusCounts,
  TestRunReportOverviewGroup,
  TestRunReportOverview,
  TestRunReportTreeNode,
  TestRunReportTreeResponse,
  TestRunReportParameter,
  TestRunReportAttachmentRef,
  TestRunReportStep,
  TestRunReportScenarioAttempt,
  TestRunReportScenarioDetail,
  TestRunReportPollStatus,
} from './test-run-reports';

export interface Project {
  id: number;
  name: string;
  slug: string;
  description?: string;
  color: string;
  tcPrefix?: string | null;
  githubRepoOwner?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export type {
  ExecutionPlanJob,
  ExecutionPlanPhase,
  ExecutionPlanSummary,
  ExecutionLayout,
  ExecutionLayoutJob,
  ExecutionLayoutPhase,
  JobAssignment,
  LayoutAssignmentSummary,
  LayoutSelectionSlot,
  GroupedLayoutValidationIssue,
  LayoutValidationIssue,
  PlanJobRoute,
  PlanRoutingIndex,
  JobPlanAutomationMode,
  JobPlanBranch,
  JobPlanDialect,
  JobPlanDocument,
  JobPlanEnvEntry,
  JobPlanJob,
  PlanDispatchExecutableRef,
  PlanDispatchOutlineSource,
  RoutingGroupIssue,
} from './job-plan';

export {
  JOB_PLAN_AUTOMATION_MODE_KEY,
  JOB_PLAN_AUTOMATION_MODES,
  readPlanAutomationMode,
  isJobPlanAutomationMode,
  JOB_PLAN_JOB_ENV_SUGGESTIONS,
  JOB_PLAN_KEY_PATTERN,
  JOB_PLAN_LEGACY_TAGS_KEY,
  JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
  JOB_PLAN_OPTIONAL_PLAN_ENV_KEYS,
  JOB_PLAN_PHASES,
  JOB_PLAN_PLAN_ENV_SUGGESTIONS,
  JOB_PLAN_REQUIRED_JOB_ENV_KEYS,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  JOB_PLAN_TESTSAURUS_REFS_KEY,
  analyzeRoutingGroups,
  applyAutomationModeToDocument,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  applyCompiledRefsToDocument,
  buildExecutionPlanSummary,
  buildExecutionPlanSummaryFromLayout,
  buildDefaultExecutionLayout,
  assignLayoutSlotsToJob,
  buildLayoutSelectionSlots,
  compileLayoutRefsForJob,
  findLayoutSlotJobIndex,
  formatLayoutSlotLabel,
  groupLayoutValidationIssues,
  removeLayoutSlotsFromJob,
  unassignLayoutSlots,
  summarizeLayoutAssignments,
  executionLayoutToJobPlanDocument,
  finalizeExecutionLayoutForSave,
  normalizeExecutionLayout,
  normalizeJobPlanConcurrency,
  isValidJobPlanParallelism,
  executionLayoutPhaseName,
  validateExecutionLayoutAgainstSelection,
  countLayoutAssignmentSlots,
  buildPlanEnvForMode,
  buildPlanRoutingIndex,
  caseMatchesRoutingGroups,
  caseTagIds,
  compileJobPlanRefsForJob,
  countCompiledRefTokens,
  countPlanRoutingCoverage,
  finalizeJobEnvForSave,
  finalizePlanEnvForSave,
  flattenRoutingGroupTagIds,
  formatEffectiveRoutingSummary,
  formatRoutingGroupLabels,
  jobHasRoutingGroups,
  jobPlanAcceptsBranch,
  normalizeJobRoutingGroups,
  planEnvSuggestionsForMode,
  planRoutesForCase,
  resolveExecutionPlanRoutingGroups,
  selectPrimaryJobPlanBranch,
  simplifyRoutingGroups,
  summarizePlanRoutingSelection,
  tagsIntersect,
  normalizeJobPhase,
  orderedPhasesFromJobs,
  readJobEnvValue,
  resolveJobPlanBranch,
  sanitizeJobPlanDocument,
} from './job-plan';

export interface TestSuite {
  id: number;
  name: string;
  description?: string;
  projectId: number;
  position: number;
  isDefault: boolean;
  bitbucketUrl?: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface TestSuiteWorkflow {
  id: number;
  suiteId: number;
  name: string;
  workflowFile: string;
  githubRepoName?: string | null;
  defaultBranch?: string | null;
  isDefault: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface RepoSummary {
  name: string;
  fullName: string;
  owner: string;
  private: boolean;
}

export interface WorkflowSummary {
  id: number;
  name: string;
  path: string;
  state: string;
}

export interface BranchSummary {
  name: string;
  commitSha: string;
  protected: boolean;
}

/** Fallback Git ref when a workflow or run has no branch configured (NV repos use master). */
export const DEFAULT_GITHUB_BRANCH = 'master';

export interface TestDataProfileSummary {
  /** Value for NV_QA_TEST_DATA (relative to tests/data, without .yml). */
  name: string;
  /** Full repo path, e.g. tests/data/demo.yml */
  path: string;
}

export function sortTestDataProfileNames(names: readonly string[]): string[] {
  return [...names].sort((a, b) => {
    if (a === 'default') return -1;
    if (b === 'default') return 1;
    return a.localeCompare(b);
  });
}

export function buildTestDataProfileNameOptions(
  profiles: readonly TestDataProfileSummary[],
  currentValue: string,
): string[] {
  const names = new Set(profiles.map((profile) => profile.name));
  const trimmed = currentValue.trim();
  if (trimmed) names.add(trimmed);
  return sortTestDataProfileNames([...names]);
}

export interface Folder {
  id: number;
  name: string;
  description?: string;
  background?: string;
  projectId: number;
  testSuiteId: number;
  parentId: number | null;
  position: number;
  parent?: Folder;
  children: Folder[];
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface Tag {
  id: number;
  name: string;
  projectId: number;
  color: string;
}

export interface MetadataItem {
  id: number;
  key: string;
  value: string;
}

// Runtime lists, with the unions derived from them, so filter UIs and DTO
// validators can iterate the allowed values instead of hand-copying them.
// Ordered low → high where the field has a natural order, which is the order
// the filter pills render in.
export const TEST_CASE_STATUSES = ['draft', 'active', 'deprecated'] as const;
export const TEST_CASE_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export const TEST_CASE_AUTOMATION_COVERAGES = [
  'manual',
  'auto',
  'modified',
  'stale',
  'skipped',
  'other',
] as const;

export type TestCaseStatus = (typeof TEST_CASE_STATUSES)[number];
export type TestCasePriority = (typeof TEST_CASE_PRIORITIES)[number];
export type TestCaseAutomationCoverage = (typeof TEST_CASE_AUTOMATION_COVERAGES)[number];

/** Which field caused a test case to match a search query. */
export type TestCaseMatchField = 'title' | 'content' | 'refId' | 'folder' | 'tag';

/** Why a test case was returned by search — drives the ⌘K match chips. */
export interface TestCaseMatch {
  fields: TestCaseMatchField[];
  /** Names of the tags that matched, when `fields` includes 'tag'. */
  tags?: string[];
  /** Excerpt around the content hit; absent for fuzzy-only matches. */
  snippet?: string;
  score: number;
}

export interface TestCase {
  id: number;
  /** Optional free-text summary; null on rows created before the field existed. */
  description?: string | null;
  refId?: string;
  title: string;
  content: string;
  folderId: number | null;
  projectId: number;
  status: TestCaseStatus;
  priority: TestCasePriority;
  automationTestCoverage: TestCaseAutomationCoverage;
  isEmbedded: boolean;
  /**
   * Manual position within the folder (1-based; 0 on rows predating the
   * column). Lists sorted "manually" order by this with an id tiebreak.
   */
  sequence: number;
  folder?: Folder | null;
  tags: Tag[];
  metadata: MetadataItem[];
  /** Present only on search results. */
  match?: TestCaseMatch;
  createdAt: string | Date;
  updatedAt: string | Date;
}

/**
 * An existing test case that already uses a title someone is about to save.
 * The rule is soft — this only ever drives a warning, never a rejection.
 */
export interface TestCaseTitleConflict {
  id: number;
  /** Nullable for pre-prefix and restored data; fall back to `TC-${id}`. */
  refId: string | null;
  title: string;
}

export const TEST_RUN_STATUSES = [
  'not_started',
  'in_progress',
  'completed',
  'created',
  'pending',
  'running',
  'ingesting',
  'partial',
  'timed_out',
  'failed',
  'stopping',
  'cancelled',
] as const;
export type TestRunStatus = (typeof TEST_RUN_STATUSES)[number];

export const TEST_RUN_MEMBERSHIPS = ['measured', 'other'] as const;
export type TestRunMembership = (typeof TEST_RUN_MEMBERSHIPS)[number];

/** Statuses that hold the one-active-GitHub-build slot. */
export const ACTIVE_GITHUB_BUILD_STATUSES = ['pending', 'running', 'ingesting', 'stopping'] as const;
export type ActiveGithubBuildStatus = (typeof ACTIVE_GITHUB_BUILD_STATUSES)[number];

export function isActiveGithubBuildStatus(status: string): status is ActiveGithubBuildStatus {
  return (ACTIVE_GITHUB_BUILD_STATUSES as readonly string[]).includes(status);
}

export const TEST_RUN_STATUS_LABELS: Record<TestRunStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  created: 'Created',
  pending: 'Pending',
  running: 'Running',
  ingesting: 'Ingesting',
  partial: 'Partial',
  timed_out: 'Timed Out',
  failed: 'Failed',
  stopping: 'Stopping…',
  cancelled: 'Stopped',
};

/** True when this execution already owns the single GitHub build slot. */
export function executionOccupiesGithubBuildSlot(
  execution: Pick<TestRunExecution, 'id' | 'status' | 'trigger' | 'startedAt' | 'githubRunId'>,
  ignoreExecutionId?: number,
): boolean {
  if (ignoreExecutionId != null && execution.id === ignoreExecutionId) return false;
  if (isActiveGithubBuildStatus(execution.status)) return true;
  return (execution.trigger === 'github' || execution.trigger === 'scheduled')
    && (execution.status === 'created' || execution.status === 'not_started')
    && !execution.startedAt
    && !execution.githubRunId;
}
export type TestRunExecutionMode = 'manual' | 'automated';
export type ExecutionStatus = 'not_executed' | 'in_progress' | 'completed' | 'passed' | 'failed' | 'skipped' | 'error' | 'other';
export type StepExecutionStatus = 'not_executed' | 'passed' | 'failed' | 'skipped' | 'error';

/** Canonical name normalization used to associate reported evidence with a step. */
export function normalizeStepEvidenceName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

/** Stable occurrence key shared by ZIP ingestion and the execution UI. */
export function buildStepEvidenceKey(name: string, occurrence: number): string {
  return `${normalizeStepEvidenceName(name)}#${occurrence}`;
}

export interface SnapshotStep {
  index: number;
  text: string;
  table?: string[][];
  docString?: { delimiter: '"""' | '```'; content: string; mediaType?: string };
}

export interface StepStatus {
  index: number;
  status: StepExecutionStatus;
  stepKey?: string;
  stepName?: string;
  message?: string;
  trace?: string;
  allureStatus?: string;
  stepIdentityCount?: number;
}

/** Read canonical JSONB arrays and legacy rows containing a JSON-encoded array. */
export function parseStepStatuses(value: unknown): StepStatus[] {
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((entry): entry is StepStatus =>
    !!entry && typeof entry === 'object' &&
    typeof (entry as StepStatus).index === 'number' &&
    typeof (entry as StepStatus).status === 'string',
  );
}

export interface TestRunArtifact {
  id: number;
  testRunItemId: number;
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  stepIndex: number | null;
  stepKey?: string | null;
  stepIdentityCount?: number | null;
  createdAt: string | Date;
}

export type TestRunExecutionTrigger = 'manual' | 'github' | 'legacy' | 'scheduled';

export interface TestRunExecutionSummary {
  total: number;
  executed: number;
  byExecutionStatus: Record<string, number>;
}

export interface TestRunIngestDiagnostics {
  driftedRefs: string[];
  unattributedResults: Array<{
    tcRefId: string | null;
    title: string | null;
    status: 'passed' | 'failed' | 'skipped' | 'error' | 'other';
    reason: string;
  }>;
}

export interface TestRunIngestHistoryEntry {
  id: number;
  githubRunAttempt: number | null;
  sourceDigest: string | null;
  githubRunId: string | null;
  createdAt: string | Date;
}

export interface TestRunExecution {
  /** True when this build kept an Allure zip. Older builds stay false. */
  hasAllureSource?: boolean;
  ingestHistory?: TestRunIngestHistoryEntry[];
  lastAcceptedGithubRunAttempt?: number | null;
  acceptedIngestId?: number | null;
  id: number;
  testRunId: number;
  executionIndex: number;
  status: TestRunStatus;
  trigger: TestRunExecutionTrigger;
  branch: string | null;
  commit: string | null;
  configurationVersion: number | null;
  testSuiteWorkflowId: number | null;
  workflowName: string | null;
  githubRepoOwner: string | null;
  githubRepoName: string | null;
  githubWorkflowFile: string | null;
  githubDispatchAttempt?: string | null;
  githubRunId: string | null;
  githubWorkflowUrl: string | null;
  githubCheckRunId: string | null;
  githubActorUserId: number | null;
  jobPlanKey: string | null;
  jobPlanYaml: string | null;
  executionPlan?: ExecutionPlanSummary | null;
  createdByUserId: number | null;
  callbackReceivedAt: string | Date | null;
  startedAt: string | Date | null;
  finishedAt: string | Date | null;
  summary?: TestRunExecutionSummary;
  ingestDiagnostics?: TestRunIngestDiagnostics | null;
  items?: TestRunItem[];
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface TestRunAutomationConfiguration {
  testRunId: number;
  version: number;
  name: string;
  description: string | null;
  testSuiteId: number;
  testSuiteName: string;
  testSuiteWorkflowId: number | null;
  workflow: TestSuiteWorkflow | null;
  availableWorkflows: TestSuiteWorkflow[];
  executionLayout: ExecutionLayout | null;
  branch: string;
  commit: string | null;
  testCaseIds: number[];
  /** Folder of each configured case, so a UI can pick the job that already holds its siblings. */
  testCaseFolderIds: Record<number, number | null>;
  outlineSelections: TestCaseSelection[];
  testCaseCount: number;
  executableScenarioCount: number;
  /** Scope removed by test case deletion and not yet reviewed. */
  scopeRemovals: TestRunScopeRemoval[];
  /** Jobs with no assignments left; skipped at dispatch rather than run as "all". */
  emptyJobs: { id: string | null; name: string }[];
  updatedAt: string | Date;
}

/** A test run a test case could be added to (see `GET /test-cases/:id/test-run-candidates`). */
export interface TestRunCandidate {
  id: number;
  name: string;
  executionMode: 'manual' | 'automated';
  status: string;
  updatedAt: string | Date;
}

/** A run that can take some of a multi-case selection (see `POST /projects/:projectId/test-run-candidates`). */
export interface TestRunBulkCandidate extends TestRunCandidate {
  /** Selected cases the run already holds: current-execution items for manual, configured cases for automated. */
  alreadyInRunTestCaseIds: number[];
  alreadyInRunCount: number;
}

export interface TestRunCandidatesForTestCases {
  /** Suite shared by the eligible cases; null when none is eligible. */
  testSuiteId: number | null;
  /** Deduplicated, non-embedded selected ids the runs were matched against. */
  eligibleTestCaseIds: number[];
  /** Embedded cases, never added to a run. */
  excludedTestCaseIds: number[];
  runs: TestRunBulkCandidate[];
}

export interface TestRunAutomationAssignmentSummary {
  /** Newly configured cases, plus configured cases that sat on no job and are now assigned (with `skipExisting`). */
  addedTestCaseIds: number[];
  movedTestCaseIds: number[];
  /** Already on a job and left there (`skipExisting`). */
  skippedTestCaseIds: number[];
}

export type TestRunAutomationAssignmentsResult = TestRunAutomationConfiguration & {
  assignment: TestRunAutomationAssignmentSummary;
};

export interface TestRunScopeRemoval {
  id: number;
  testCaseId: number;
  refId: string;
  title: string;
  kind: string;
  jobName: string | null;
  caseState: 'trashed' | 'restored';
}

export interface TestCaseSelection {
  testCaseId: number;
  rowIndexes: number[];
}

export interface UpdateTestRunAutomationConfigurationPayload {
  expectedVersion: number;
  name: string;
  description: string | null;
  testSuiteWorkflowId: number;
  executionLayout?: ExecutionLayout | null;
  branch: string;
  commit: string | null;
  testCaseIds: number[];
  outlineSelections?: TestCaseSelection[];
}

export interface TestRunItem {
  retryCount?: number;
  id: number;
  testRunId: number;
  testRunExecutionId?: number;
  parentOutlineId: number | null;
  outlineIdx: number | null;
  tcRefId: string | null;
  /** Null once the source case was permanently purged; the item keeps its snapshot. */
  testCaseId: number | null;
  /** Set when the source case was moved to Trash or purged. */
  sourceDeletedAt?: string | Date | null;
  testRunSnapshotId?: number | null;
  snapshotTitle?: string | null;
  snapshotSteps?: unknown;
  snapshotStepsList?: SnapshotStep[] | null;
  snapshotBackground?: string | null;
  snapshotTags?: unknown;
  snapshotFolderId?: number | null;
  executionStatus: ExecutionStatus;
  assignedTo: string | null;
  notes: string | null;
  stepStatuses: StepStatus[] | null;
  errorLog?: string | null;
  errorStack?: string | null;
  jiraTicketId: string | null;
  jiraCommentId: string | null;
  jiraPostedAt: string | null;
  testCase: TestCase;
  artifacts: TestRunArtifact[];
  createdAt: string | Date;
  updatedAt: string | Date;
}

interface TestRunBase {
  id: number;
  name: string;
  description: string | null;
  status: TestRunStatus;
  projectId: number;
  testSuiteId?: number | null;
  testSuiteWorkflowId?: number | null;
  testSuiteWorkflow?: TestSuiteWorkflow | null;
  currentExecutionId?: number | null;
  currentExecution?: TestRunExecution | null;
  summary?: TestRunExecutionSummary;
  scope?: 'full' | 'subset';
  scopeFilter?: Record<string, unknown> | null;
  branch?: string | null;
  commit?: string | null;
  githubRunId?: string | null;
  githubWorkflowUrl?: string | null;
  githubCheckRunId?: string | null;
  callbackReceivedAt?: string | Date | null;
  startedAt?: string | Date | null;
  finishedAt?: string | Date | null;
  items: TestRunItem[];
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface ManualTestRun extends TestRunBase {
  executionMode: 'manual';
}

export interface AutomatedTestRun extends TestRunBase {
  executionMode: 'automated';
}

export type TestRun = ManualTestRun | AutomatedTestRun;

export interface ProjectStats {
  calculatedAt: string;
  testCases: {
    total: number;
    byStatus: { draft: number; active: number; deprecated: number };
    byPriority: { low: number; medium: number; high: number; critical: number };
    recentlyAdded: Pick<TestCase, 'id' | 'refId' | 'title' | 'status' | 'priority' | 'createdAt'>[];
  };
  testRuns: {
    total: number;
    byStatus: {
      not_started: number;
      in_progress: number;
      completed: number;
      created?: number;
      pending?: number;
      running?: number;
      ingesting?: number;
      partial?: number;
      timed_out?: number;
      failed?: number;
    };
    recent: {
      id: number; name: string; status: TestRunStatus; createdAt: string | Date;
      itemCount: number; passCount: number; failCount: number; skipCount: number; errorCount: number;
    }[];
    passRateTrend: {
      id: number; executionId: number; name: string; createdAt: string | Date; finishedAt: string | Date;
      passCount: number; failCount: number; errorCount: number; executedCount: number; passRate: number | null;
    }[];
  };
  coverage: {
    eligibleCount: number;
    autoCount: number;
    manualCount: number;
    modifiedCount: number;
    staleCount: number;
    skippedCount: number;
    otherCount: number;
    unknownCount: number;
    coveragePercent: number | null;
  };
  tags: { id: number; name: string; color: string; count: number }[];
  folderBreakdown: { id: number; name: string; testCaseCount: number }[];
  teamWorkload: { assignedTo: string; total: number; done: number }[];
}

export type AutomationFailureRateAvailability =
  | 'not_configured'
  | 'awaiting_refresh'
  | 'no_eligible_results'
  | 'ready'
  | 'stale';

export interface AutomationReportingTestRun {
  id: number;
  name: string;
  branch: string | null;
  status: TestRunStatus;
}

export interface AutomationFailureRate {
  snapshotId?: number | null;
  availability: AutomationFailureRateAvailability;
  selectedRunCount: number;
  contributingRunCount: number;
  executedCount: number;
  failedCount: number;
  errorCount: number;
  failureRate: number | null;
  calculatedAt: string | null;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    pages: number;
    timestamp: string;
  };
}

export interface ApiResponse<T> {
  data: T;
  meta: { timestamp: string };
}

export type ProjectBackupTrigger = 'manual' | 'scheduled';
export type ProjectBackupStatus = 'pending' | 'completed' | 'failed';

export interface ProjectBackupRecord {
  id: number;
  projectId: number;
  trigger: ProjectBackupTrigger;
  status: ProjectBackupStatus;
  filename: string;
  storageKey: string | null;
  sizeBytes: number | null;
  checksumSha256: string | null;
  startedAt: string | Date;
  completedAt: string | Date | null;
  errorSummary: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface ProjectBackupManifest {
  schemaVersion: number;
  appVersion: string;
  createdAt: string;
  sourceProject: {
    id: number;
    name: string;
    slug: string;
  };
  sections: Record<string, number>;
  files: Array<{
    path: string;
    size: number;
    sha256: string;
  }>;
}

export type WorkflowType = 'test_case_generation' | 'jira_generation' | 'coverage_analysis' | 'automation_task';
export type WorkflowEntrypoint = 'chat' | `page:${string}`;
export type IntentType = 'assistant_help' | WorkflowType;
export type RiskLevel = 'safe' | 'risky' | 'side_effect';

export interface ResolvedPromptSnapshot {
  nodeKey: string;
  templateKey: string;
  promptVersionLabel: string;
  resolvedText: string;
}

export interface WorkflowRunRequest<TInput = unknown> {
  workflowType: WorkflowType;
  entrypoint: WorkflowEntrypoint;
  input: TInput;
  actorUserId: number;
  projectId: number;
  idempotencyKey?: string;
  sessionId?: number;
}

export interface WorkflowRunResult<TResult = unknown> {
  runId: number;
  workflowType: WorkflowType;
  status: 'completed' | 'failed' | 'running';
  result?: TResult;
  error?: string;
  promptSnapshot?: ResolvedPromptSnapshot[];
}

export interface WorkflowRunEvent {
  type: 'status' | 'node_start' | 'node_end' | 'guardrail' | 'result' | 'error';
  runId: number;
  nodeKey?: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

export interface WorkflowPromptUsageItem {
  workflowType: string;
  nodeKey: string;
  promptTemplateKey: string;
}

export interface WorkflowRunReplayMetadata {
  run: Record<string, unknown>;
  events: Record<string, unknown>[];
  nodeExecutions: Record<string, unknown>[];
}

export interface ProjectBackupValidationResult {
  schemaVersion: number;
  sourceProjectName: string;
  targetProjectId: number;
  targetProjectName: string;
  sections: Record<string, number>;
  unmatchedMemberEmails: string[];
  unmatchedChatUserEmails: string[];
  missingRoleNames: string[];
  missingFiles: string[];
  warnings: string[];
  canRestore: boolean;
}

export interface ProjectBackupRestoreResult {
  projectId: number;
  projectName: string;
  restoredBackupId?: number | null;
  restoredAt: string;
  warnings: string[];
  skippedMemberEmails: string[];
  skippedChatUserEmails: string[];
}

export type ArchivalStatusMode = 'in' | 'not_in';
export type ArchivalNameMode = 'matches' | 'not_matches';
export type ScheduleExecutionStatus = 'running' | 'completed' | 'failed';

export interface TestRunArchivalExecutionResult {
  matchedCount: number;
  deletedCount: number;
  skippedCount: number;
  policyId: string;
  projectId: number;
}

export interface TestRunArchivalExecution {
  id: string;
  scheduleId: string;
  status: ScheduleExecutionStatus;
  startedAt: string | Date;
  finishedAt: string | Date | null;
  result: TestRunArchivalExecutionResult | null;
  error: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface TestRunArchivalPolicy {
  id: string;
  projectId: number;
  scheduleId: string;
  name: string;
  cronExpression: string;
  timezone: string;
  isEnabled: boolean;
  olderThanDays: number;
  statusMode: ArchivalStatusMode | null;
  statuses: TestRunStatus[];
  nameMode: ArchivalNameMode | null;
  namePattern: string | null;
  executionMode: TestRunExecutionMode | null;
  executionCount: number;
  lastRunAt: string | Date | null;
  nextRunAt: string | Date | null;
  lastErrorAt: string | Date | null;
  lastErrorMessage: string | null;
  lastExecution: TestRunArchivalExecution | null;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface CreateTestRunArchivalPolicyPayload {
  name: string;
  cronExpression: string;
  timezone?: string;
  isEnabled?: boolean;
  olderThanDays: number;
  statusMode?: ArchivalStatusMode | null;
  statuses?: TestRunStatus[];
  nameMode?: ArchivalNameMode | null;
  namePattern?: string | null;
  executionMode?: TestRunExecutionMode | null;
}

export interface UpdateTestRunArchivalPolicyPayload extends Partial<CreateTestRunArchivalPolicyPayload> {}

// ── Jira quality check types ─────────────────────────────────────────────────

export type JiraReadiness =
  | 'READY_FOR_TEST_GENERATION'
  | 'PARTIAL_GENERATION_ONLY'
  | 'NOT_READY';

export type GenerationMode = 'FULL' | 'HAPPY_PATH_ONLY' | 'SKELETON_ONLY' | 'BLOCKED';

export type CanGenerateFlags = {
  happyPath: boolean;
  negativeCases: boolean;
  permissionCases: boolean;
  edgeCases: boolean;
  apiCases: boolean;
  uiCases: boolean;
  integrationCases: boolean;
  regressionCases: boolean;
};

export interface JiraQualityResult {
  readiness: JiraReadiness;
  generationMode: GenerationMode;
  score: { total: number; max: 31; breakdown: Record<string, number> };
  summary: string;
  canGenerate: CanGenerateFlags;
  missingInformation: { category: string; issue: string; impact: string }[];
  ambiguousStatements: { text: string; reason: string }[];
  riskFlags: string[];
  recommendedClarifyingQuestions: string[];
  suggestedImprovedAcceptanceCriteria: string[];
  testGenerationGuidance: { recommendedMode: string; instruction: string };
  ticketId: string;
  ticketUrl: string;
  subTaskSummaries?: { key: string; summary: string; ac: string | null }[];
}

// ── LLM model cards (catalog + BYOK) ─────────────────────────────────────────

export const LLM_PROVIDERS = ['openai', 'gemini', 'anthropic'] as const;
export type LlmProviderId = (typeof LLM_PROVIDERS)[number];

export const LLM_MODEL_CARD_KINDS = ['system', 'personal'] as const;
export type LlmModelCardKind = (typeof LLM_MODEL_CARD_KINDS)[number];

export const LLM_PROVIDER_LABELS: Record<LlmProviderId, string> = {
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  anthropic: 'Anthropic',
};

/** One entry in a provider's live model list, as returned by the available-models endpoint. */
export interface LlmModelOption {
  id: string;
  label: string;
}

export interface ListProviderModelsPayload {
  provider: LlmProviderId;
  /** A key the user has typed but not saved yet. */
  apiKey?: string;
  /** Reuse the encrypted key already stored on this card. */
  modelCardId?: number;
}

export interface LlmModelCardCatalogEntry {
  id: number;
  kind: LlmModelCardKind;
  displayName: string;
  provider: LlmProviderId;
  model: string;
  enabled: boolean;
  supportsChatTools: boolean;
  isDefault: boolean;
}

export interface LlmModelCardCatalogResponse {
  defaultSystemModelCardId: number | null;
  cards: LlmModelCardCatalogEntry[];
}

export interface LlmModelCardPublic {
  id: number;
  kind: LlmModelCardKind;
  displayName: string;
  provider: LlmProviderId;
  model: string;
  temperature: number | null;
  maxOutputTokens: number | null;
  enabled: boolean;
  supportsChatTools: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  isDefault: boolean;
  /** True when an encrypted API key is stored on this card (system or personal). */
  hasSecret: boolean;
}

// TEMPORARY: Cucumber Studio import types — remove after migration is complete.

export interface CucumberFolder {
  id: string;
  name: string;
  parentId: string | null;
  migration?: CucumberMigrationState;
}

export interface CucumberTag {
  id: string;
  key: string;
  value: string;
}

export interface CucumberScenario {
  id: string;
  name: string;
  description: string;
  folderId: string;
  folderName: string | null;
  /** Gherkin text reconstructed from steps by the backend */
  content: string;
  priority: string | null;
  tags: CucumberTag[];
  migration?: CucumberMigrationState;
}

export interface CucumberScenariosPage {
  data: CucumberScenario[];
  meta: {
    total: number;
    page: number;
    perPage: number;
    pages: number;
  };
}

export interface CucumberImportResult {
  imported: number;
  skipped: number;
  folderIds: number[];
  foldersCreated?: number;
  foldersReused?: number;
  testCasesImported?: number;
  failures?: Array<{
    scenarioId?: string;
    sourceFolderPath?: string[];
    destinationSegment?: string;
    message: string;
  }>;
}

export type CucumberImportMode = 'selected-scenarios' | 'whole-folder-tree';

export interface CucumberScenarioFolderPathMap {
  [scenarioId: string]: string[];
}

export type CucumberMigrationStatus = 'pending' | 'imported' | 'skipped';
export type CucumberSkipSource = 'scenario' | 'folder';
export type CucumberSkipMode = 'direct' | 'inherited';

export interface CucumberMigrationState {
  status: CucumberMigrationStatus;
  testsaurusTestCaseId?: number | null;
  skipSource?: CucumberSkipSource | null;
  skipMode?: CucumberSkipMode | null;
  skipReason?: string | null;
}

// ─── Test run attachments ─────────────────────────────────────────────────────

/**
 * Extensions accepted as test run attachments. Lives here so the picker, the
 * client-side check and the server-side guard cannot drift apart — a UI that
 * offers a type the API rejects is its own kind of bug.
 *
 * `.svg` and `.html` are deliberately absent: both are documents that can carry
 * script and execute when opened directly from the file-serving origin.
 */
export const TEST_RUN_ATTACHMENT_EXTENSIONS = [
  '.csv',
  '.gif',
  '.jpeg',
  '.jpg',
  '.json',
  '.log',
  '.pdf',
  '.png',
  '.txt',
  '.webp',
  '.xml',
  '.zip',
] as const;

/** Per-file cap for a manually attached artifact. */
export const MAX_TEST_RUN_ATTACHMENT_BYTES = 25 * 1024 * 1024;

export * from './automation-health-check';
export * from './github-test-run-dispatch';
export * from './hung-build-cleanup';
export * from './github-build-reconcile';
export * from './test-run-notifications';
export * from './dashboard';
export * from './test-case-filter';

export * from './gherkin-validation-messages';
export * from './error-rate';
export * from './test-coverage';
export * from './test-case-health';
export * from './failure-trends';

export * from './test-case-trash';
