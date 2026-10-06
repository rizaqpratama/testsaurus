/** DEMO-QAX shape. `id` is the Testsaurus project id and matches `NV_QA_PROJECT_ID`. */
export type JobPlanDialect = 'python';

export interface JobPlanEnvEntry {
  key: string;
  value: string;
}

export interface JobPlanJob {
  name: string;
  /** Execution wave. Defaults to P2 when the YAML omits it. */
  phase: string;
  /** Optional ordered group inside a phase, for example "Stage 1". */
  queue?: string;
  /** OR groups of AND tag ids. A case routes when it satisfies every tag in any one group. */
  routingGroups?: number[][];
  /** Legacy flat tags. Migrated to OR groups on read; not persisted after normalize. */
  tagIds?: number[];
  /** Per-job env (`NV_SYSTEM_ID`, `NV_QA_TEST_DATA`, …). Routing uses `routingGroups`, not env. */
  env: JobPlanEnvEntry[];
}

export const JOB_PLAN_AUTOMATION_MODES = ['api', 'mobile', 'web'] as const;

export type JobPlanAutomationMode = typeof JOB_PLAN_AUTOMATION_MODES[number];

export interface JobPlanBranch {
  branchName: string;
  /** All jobs in this git branch share one runner automation mode. */
  automationMode?: JobPlanAutomationMode;
  jobs: JobPlanJob[];
}

export interface JobPlanDocument {
  dialect?: JobPlanDialect;
  /** Testsaurus project id. Written as YAML `id` and `NV_QA_PROJECT_ID`. */
  id: string;
  /** Plan code. Written as YAML `name` and kept equal to the plan key. */
  name?: string;
  env: JobPlanEnvEntry[];
  branches: JobPlanBranch[];
}

export interface ProjectJobPlan {
  id: number;
  projectId: number;
  key: string;
  document: JobPlanDocument;
  createdAt: string | Date;
  updatedAt: string | Date;
}

export interface CreateProjectJobPlanPayload {
  key: string;
  document: JobPlanDocument;
}

export interface UpdateProjectJobPlanPayload {
  key?: string;
  document?: JobPlanDocument;
}

export interface ImportJobPlanPayload {
  yaml: string;
  key?: string;
}

export interface ImportJobPlanResult {
  key: string;
  document: JobPlanDocument;
}

export const JOB_PLAN_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const JOB_PLAN_PLAN_ENV_SUGGESTIONS = [
  'NV_QA_BUILD_NAME',
  'NV_QA_PROJECT_ID',
  'NV_QA_PARALLEL',
  'NV_QA_PRIORITY',
  'NV_QA_AUTOMATION_MODE',
  'NV_QA_FORCE_RERUN',
  'NV_QA_MAESTRO_HTML_REPORT',
  'NV_QA_MOBILE_APP_URL',
  'NV_QA_MOBILE_APP_KEY',
  'NV_QA_MAESTRO_OUTPUT_SCRIPT',
  'NV_QA_MAESTRO_EXPORT_SCRIPT',
] as const;

export const JOB_PLAN_JOB_ENV_SUGGESTIONS = [
  'NV_QA_TEST_DATA',
  'NV_SYSTEM_ID',
  'NV_QA_MOBILE_FARM_APP_REF',
  'NV_QA_MOBILE_FARM_DURATION_SECONDS',
  'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS',
] as const;

export const JOB_PLAN_REQUIRED_JOB_ENV_KEYS = [
  'NV_SYSTEM_ID',
  'NV_QA_TEST_DATA',
] as const;

/** Per-job mobile farm lease settings. Optional at save; omit when empty. */
export const JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS = [
  'NV_QA_MOBILE_FARM_APP_REF',
  'NV_QA_MOBILE_FARM_DURATION_SECONDS',
  'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS',
] as const;

export const JOB_PLAN_PHASES = ['P0', 'P1', 'P2', 'P3', 'P4'] as const;

/** Export-only plan env key. Present on dispatched YAML, stripped on import. */
export const JOB_PLAN_TESTSAURUS_PLAN_KEY = 'NV_QA_TESTSAURUS_PLAN';

/** Dispatch-only per-job env key. Compiled from selected cases and job tags. */
export const JOB_PLAN_TESTSAURUS_REFS_KEY = 'NV_QA_TESTSAURUS_REFS';

export const JOB_PLAN_AUTOMATION_MODE_KEY = 'NV_QA_AUTOMATION_MODE';

export const JOB_PLAN_LEGACY_TAGS_KEY = 'NV_QA_TAGS';

export function readPlanAutomationMode(env: JobPlanEnvEntry[]): JobPlanAutomationMode {
  const value = env.find((entry) => entry.key === JOB_PLAN_AUTOMATION_MODE_KEY)?.value.trim();
  if (value && (JOB_PLAN_AUTOMATION_MODES as readonly string[]).includes(value)) {
    return value as JobPlanAutomationMode;
  }
  return 'api';
}

export function isJobPlanAutomationMode(value: string): value is JobPlanAutomationMode {
  return (JOB_PLAN_AUTOMATION_MODES as readonly string[]).includes(value);
}

const PLAN_ENV_KEYS_BY_MODE: Record<JobPlanAutomationMode, readonly string[]> = {
  api: [
    'NV_QA_BUILD_NAME',
    'NV_QA_PARALLEL',
    'NV_QA_PRIORITY',
  ],
  web: [
    'NV_QA_BUILD_NAME',
    'NV_QA_PARALLEL',
    'NV_QA_PRIORITY',
  ],
  mobile: [
    'NV_QA_BUILD_NAME',
    'NV_QA_PARALLEL',
    'NV_QA_PRIORITY',
    'NV_QA_FORCE_RERUN',
    'NV_QA_MAESTRO_HTML_REPORT',
    'NV_QA_MOBILE_APP_URL',
    'NV_QA_MOBILE_APP_KEY',
    'NV_QA_MAESTRO_OUTPUT_SCRIPT',
    'NV_QA_MAESTRO_EXPORT_SCRIPT',
  ],
};

const PLAN_ENV_TEMPLATE_BY_MODE: Record<JobPlanAutomationMode, readonly JobPlanEnvEntry[]> = {
  api: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'NV_QA_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' },
  ],
  web: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'NV_QA_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' },
  ],
  mobile: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'NV_QA_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'HighPriority' },
    { key: 'NV_QA_FORCE_RERUN', value: '1' },
    { key: 'NV_QA_MAESTRO_HTML_REPORT', value: '0' },
    { key: 'NV_QA_MOBILE_APP_URL', value: '' },
    { key: 'NV_QA_MOBILE_APP_KEY', value: 'driver-app' },
    { key: 'NV_QA_MAESTRO_OUTPUT_SCRIPT', value: 'scripts/output.js' },
    { key: 'NV_QA_MAESTRO_EXPORT_SCRIPT', value: 'scripts/nvExportOutput.js' },
  ],
};

const JOB_ENV_TEMPLATE_BY_MODE: Record<JobPlanAutomationMode, readonly JobPlanEnvEntry[]> = {
  api: [
    { key: 'NV_SYSTEM_ID', value: '' },
    { key: 'NV_QA_TEST_DATA', value: '' },
  ],
  web: [
    { key: 'NV_SYSTEM_ID', value: '' },
    { key: 'NV_QA_TEST_DATA', value: '' },
  ],
  mobile: [
    { key: 'NV_SYSTEM_ID', value: '' },
    { key: 'NV_QA_TEST_DATA', value: '' },
    { key: 'NV_QA_MOBILE_FARM_APP_REF', value: '' },
    { key: 'NV_QA_MOBILE_FARM_DURATION_SECONDS', value: '' },
    { key: 'NV_QA_MOBILE_FARM_WAIT_TIMEOUT_SECONDS', value: '' },
  ],
};

function upsertEnvEntry(env: JobPlanEnvEntry[], key: string, value: string): JobPlanEnvEntry[] {
  const index = env.findIndex((entry) => entry.key === key);
  if (index >= 0) {
    const next = [...env];
    next[index] = { key, value };
    return next;
  }
  return [...env, { key, value }];
}

/** Env keys typically used for the selected runner mode (plan-level defaults). */
export function planEnvSuggestionsForMode(mode: JobPlanAutomationMode): readonly string[] {
  return PLAN_ENV_KEYS_BY_MODE[mode];
}

export function buildPlanEnvForMode(mode: JobPlanAutomationMode, projectId: string): JobPlanEnvEntry[] {
  return applyAutomationModeToPlanEnv([], mode, { projectId });
}

export function applyAutomationModeToPlanEnv(
  env: JobPlanEnvEntry[],
  mode: JobPlanAutomationMode,
  options?: { projectId?: string },
): JobPlanEnvEntry[] {
  const managed = new Set([
    JOB_PLAN_AUTOMATION_MODE_KEY,
    'NV_QA_PROJECT_ID',
    JOB_PLAN_TESTSAURUS_PLAN_KEY,
  ]);
  const editable = env.filter((entry) => !managed.has(entry.key));
  const normalized = PLAN_ENV_TEMPLATE_BY_MODE[mode].map(({ key, value: templateValue }) => {
    const existing = editable.find((entry) => entry.key === key);
    return { key, value: existing?.value ?? templateValue };
  });

  let next = [...normalized];
  next = upsertEnvEntry(next, JOB_PLAN_AUTOMATION_MODE_KEY, mode);
  if (options?.projectId?.trim()) {
    next = upsertEnvEntry(next, 'NV_QA_PROJECT_ID', options.projectId.trim());
  }
  const marker = env.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_PLAN_KEY);
  if (marker) {
    next = upsertEnvEntry(next, JOB_PLAN_TESTSAURUS_PLAN_KEY, marker.value);
  }
  return next;
}

export function applyAutomationModeToJobEnv(
  env: JobPlanEnvEntry[],
  mode: JobPlanAutomationMode,
): JobPlanEnvEntry[] {
  const withoutManaged = env.filter(
    (entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY && entry.key !== JOB_PLAN_LEGACY_TAGS_KEY,
  );
  return JOB_ENV_TEMPLATE_BY_MODE[mode].map(({ key, value: templateValue }) => {
    const existing = withoutManaged.find((entry) => entry.key === key);
    return { key, value: existing?.value ?? templateValue };
  });
}

/** Normalize job env for persistence/YAML export; drop empty optional mobile farm vars. */
export function finalizeJobEnvForSave(
  env: JobPlanEnvEntry[],
  mode: JobPlanAutomationMode,
): JobPlanEnvEntry[] {
  const normalized = applyAutomationModeToJobEnv(env, mode);
  if (mode !== 'mobile') return normalized;
  const optional = new Set<string>(JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS);
  return normalized.filter((entry) => !optional.has(entry.key) || entry.value.trim());
}

/** Apply plan + job env defaults when automation mode changes on a full document draft. */
export function applyAutomationModeToDocument(
  document: JobPlanDocument,
  mode: JobPlanAutomationMode,
): JobPlanDocument {
  const branch = document.branches[0];
  if (!branch) {
    return {
      ...document,
      env: applyAutomationModeToPlanEnv(document.env, mode, { projectId: document.id }),
    };
  }

  return {
    ...document,
    env: applyAutomationModeToPlanEnv(document.env, mode, { projectId: document.id }),
    branches: [{
      ...branch,
      automationMode: mode,
      jobs: branch.jobs.map((job) => ({
        ...job,
        env: applyAutomationModeToJobEnv(job.env, mode),
      })),
    }],
  };
}

/** Drop legacy JSON fields and keep exactly one git branch per plan. */
export function sanitizeJobPlanDocument(document: JobPlanDocument): JobPlanDocument {
  const branch = selectPrimaryJobPlanBranch(document);
  return {
    dialect: document.dialect,
    id: document.id,
    name: document.name,
    env: document.env.map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
    branches: [{
      branchName: branch.branchName,
      ...(branch.automationMode ? { automationMode: branch.automationMode } : {}),
      jobs: branch.jobs.map((job) => {
        const routingGroups = normalizeJobRoutingGroups(job);
        return {
          name: job.name,
          phase: job.phase,
          routingGroups,
          env: job.env
            .filter((entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY
              && entry.key !== JOB_PLAN_LEGACY_TAGS_KEY)
            .map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
        };
      }),
    }],
  };
}

/** Prefer `master`, otherwise the first branch. Used when coalescing legacy multi-branch plans. */
export function selectPrimaryJobPlanBranch(document: JobPlanDocument): JobPlanBranch {
  if (!document.branches.length) {
    return {
      branchName: 'master',
      automationMode: readPlanAutomationMode(document.env),
      jobs: [],
    };
  }
  if (document.branches.length === 1) {
    return document.branches[0];
  }
  const master = document.branches.find((entry) => entry.branchName.trim() === 'master');
  return master ?? document.branches[0];
}

export function normalizeJobRoutingGroups(
  job: { routingGroups?: number[][]; tagIds?: number[] },
): number[][] {
  const rawGroups = job.routingGroups;
  if (Array.isArray(rawGroups)) {
    const groups = rawGroups
      .filter((group): group is number[] => Array.isArray(group))
      .map((group) => [...new Set(
        group.filter((tagId) => Number.isInteger(tagId) && tagId > 0),
      )])
      .filter((group) => group.length > 0);
    if (groups.length) return groups;
  }

  const tagIds = job.tagIds ?? [];
  if (!tagIds.length) return [];
  return tagIds.map((tagId) => [tagId]);
}

export function jobHasRoutingGroups(groups: number[][]): boolean {
  return groups.some((group) => group.length > 0);
}

export function caseMatchesRoutingGroups(groups: number[][], caseTagIds: number[]): boolean {
  if (!jobHasRoutingGroups(groups) || !caseTagIds.length) return false;
  const caseSet = new Set(caseTagIds);
  return groups.some((group) => group.every((tagId) => caseSet.has(tagId)));
}

export function flattenRoutingGroupTagIds(groups: number[][]): number[] {
  return [...new Set(groups.flat())];
}

export function formatRoutingGroupLabels(
  groups: number[][],
  tagNameById?: Record<number, string>,
): string[] {
  return groups.map((group) =>
    group.map((tagId) => tagNameById?.[tagId]?.trim() || `#${tagId}`).join(' + '),
  );
}

export interface RoutingGroupIssue {
  kind: 'redundant-group';
  groupIndex: number;
  coveredByGroupIndex: number;
}

function normalizeRoutingGroupList(groups: number[][]): number[][] {
  return groups
    .filter((group): group is number[] => Array.isArray(group))
    .map((group) => [...new Set(group.filter((tagId) => Number.isInteger(tagId) && tagId > 0))])
    .filter((group) => group.length > 0);
}

function routingGroupsEqual(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  const leftSet = new Set(left);
  return right.every((tagId) => leftSet.has(tagId));
}

/** True when `inner` is a proper subset of `outer` (every inner tag is in outer, and outer is larger). */
function isStrictSupersetGroup(outer: number[], inner: number[]): boolean {
  if (inner.length >= outer.length) return false;
  const outerSet = new Set(outer);
  return inner.every((tagId) => outerSet.has(tagId));
}

export function analyzeRoutingGroups(groups: number[][]): RoutingGroupIssue[] {
  const normalized = normalizeRoutingGroupList(groups);
  const issues: RoutingGroupIssue[] = [];

  for (let groupIndex = 0; groupIndex < normalized.length; groupIndex += 1) {
    for (let coveredByGroupIndex = 0; coveredByGroupIndex < normalized.length; coveredByGroupIndex += 1) {
      if (groupIndex === coveredByGroupIndex) continue;
      if (routingGroupsEqual(normalized[groupIndex], normalized[coveredByGroupIndex])) {
        if (coveredByGroupIndex < groupIndex) {
          issues.push({ kind: 'redundant-group', groupIndex, coveredByGroupIndex });
          break;
        }
        continue;
      }
      if (isStrictSupersetGroup(normalized[groupIndex], normalized[coveredByGroupIndex])) {
        issues.push({ kind: 'redundant-group', groupIndex, coveredByGroupIndex });
        break;
      }
    }
  }

  return issues;
}

/** Subset-minimal groups after removing strict-superset and duplicate redundancies. */
export function simplifyRoutingGroups(groups: number[][]): number[][] {
  const normalized = normalizeRoutingGroupList(groups);
  const kept: number[][] = [];

  for (let groupIndex = 0; groupIndex < normalized.length; groupIndex += 1) {
    const group = normalized[groupIndex];
    let redundant = false;
    for (let otherIndex = 0; otherIndex < normalized.length; otherIndex += 1) {
      if (groupIndex === otherIndex) continue;
      const other = normalized[otherIndex];
      if (routingGroupsEqual(group, other) && otherIndex < groupIndex) {
        redundant = true;
        break;
      }
      if (isStrictSupersetGroup(group, other)) {
        redundant = true;
        break;
      }
    }
    if (!redundant) kept.push(group);
  }

  return kept;
}

export function formatEffectiveRoutingSummary(
  groups: number[][],
  tagNameById?: Record<number, string>,
): string {
  const simplified = simplifyRoutingGroups(groups);
  if (!simplified.length) return 'No routing tags';
  return formatRoutingGroupLabels(simplified, tagNameById).join('  or  ');
}

/**
 * A plan can run when the test-run ref equals one of its branches, or when the
 * plan includes `master`. The runner falls back to master jobs for unknown refs.
 */
export function jobPlanAcceptsBranch(document: JobPlanDocument, branch: string): boolean {
  const requested = branch.trim();
  if (!requested) return false;
  const names = document.branches
    .map((entry) => entry.branchName.trim())
    .filter((name) => name.length > 0);
  return names.includes(requested) || names.includes('master');
}

export interface ExecutionPlanJob {
  name: string;
  phase: string;
  routingGroups: number[][];
  routingGroupLabels: string[];
  /** Flat union of all routing tag ids. */
  routingTagIds: number[];
  /** @deprecated Prefer routingGroupLabels. Kept for older execution snapshots. */
  routingTagNames?: string[];
  /** Present on dispatched snapshots when refs were compiled onto the job. */
  compiledCaseCount?: number;
  automationMode: JobPlanAutomationMode;
}

export interface ExecutionPlanPhase {
  phase: string;
  jobs: ExecutionPlanJob[];
}

export interface ExecutionPlanSummary {
  planKey: string;
  branchName: string;
  requestedBranch: string;
  phased: boolean;
  phases: ExecutionPlanPhase[];
}

const DEFAULT_JOB_PHASE = 'P2';

export function normalizeJobPhase(phase?: string): string {
  const value = phase?.trim();
  return value || DEFAULT_JOB_PHASE;
}

export function orderedPhasesFromJobs(jobs: JobPlanJob[]): string[] {
  const present = new Set(jobs.map((job) => normalizeJobPhase(job.phase)));
  const known = JOB_PLAN_PHASES.filter((phase) => present.has(phase));
  const extra = [...present].filter(
    (phase) => !JOB_PLAN_PHASES.includes(phase as (typeof JOB_PLAN_PHASES)[number]),
  );
  return [...known, ...extra];
}

export function resolveJobPlanBranch(
  document: JobPlanDocument,
  branch: string,
): JobPlanBranch | null {
  const requested = branch.trim();
  if (!requested) return null;

  const exact = document.branches.find((entry) => entry.branchName.trim() === requested);
  if (exact) return exact;

  if (requested !== 'master') {
    const master = document.branches.find((entry) => entry.branchName.trim() === 'master');
    if (master) return master;
  }

  return null;
}

export function readJobEnvValue(job: JobPlanJob, key: string): string | null {
  const entry = job.env.find((candidate) => candidate.key === key);
  const value = entry?.value?.trim();
  return value || null;
}

function readJobAutomationMode(
  job: JobPlanJob,
  branch: JobPlanBranch,
  planEnv: JobPlanEnvEntry[],
): JobPlanAutomationMode {
  const jobMode = readJobEnvValue(job, JOB_PLAN_AUTOMATION_MODE_KEY);
  if (jobMode && isJobPlanAutomationMode(jobMode)) return jobMode;
  if (branch.automationMode && isJobPlanAutomationMode(branch.automationMode)) {
    return branch.automationMode;
  }
  return readPlanAutomationMode(planEnv);
}

function isTestsaurusPhasedPlan(planEnv: JobPlanEnvEntry[]): boolean {
  const marker = planEnv.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_PLAN_KEY)?.value.trim();
  return marker === '1';
}

function resolveTagNames(tagIds: number[], tagNameById?: Record<number, string>): string[] {
  if (!tagIds.length) return [];
  return tagIds.map((tagId) => tagNameById?.[tagId]?.trim() || `#${tagId}`);
}

export function countCompiledRefTokens(refs: string | null | undefined): number {
  if (!refs?.trim()) return 0;
  return refs.split(',').map((token) => token.trim()).filter(Boolean).length;
}

export function buildExecutionPlanSummary(input: {
  document: JobPlanDocument;
  planKey: string;
  branch: string;
  /** When omitted, reads NV_QA_TESTSAURUS_PLAN from plan env (absent on imported plans). */
  phased?: boolean;
  tagNameById?: Record<number, string>;
  /** Dispatch snapshot refs keyed by job name. */
  compiledRefsByJobName?: Record<string, string>;
}): ExecutionPlanSummary | null {
  const requestedBranch = input.branch.trim();
  if (!requestedBranch) return null;

  const branch = resolveJobPlanBranch(input.document, requestedBranch);
  if (!branch) return null;

  const planKey = input.planKey.trim();
  if (!planKey) return null;

  const jobsByPhase = new Map<string, ExecutionPlanJob[]>();
  for (const job of branch.jobs) {
    const phase = normalizeJobPhase(job.phase);
    const executionJob: ExecutionPlanJob = {
      name: job.name,
      phase,
      routingGroups,
      routingGroupLabels: formatRoutingGroupLabels(
        simplifyRoutingGroups(routingGroups),
        input.tagNameById,
      ),
      routingTagIds,
      routingTagNames: resolveTagNames(routingTagIds, input.tagNameById),
      automationMode: readJobAutomationMode(job, branch, input.document.env),
      ...(compiledRefs != null ? { compiledCaseCount: countCompiledRefTokens(compiledRefs) } : {}),
    };
    const bucket = jobsByPhase.get(phase) ?? [];
    bucket.push(executionJob);
    jobsByPhase.set(phase, bucket);
  }

  const phases = orderedPhasesFromJobs(branch.jobs)
    .map((phase) => ({
      phase,
      jobs: jobsByPhase.get(phase) ?? [],
    }))
    .filter((entry) => entry.jobs.length > 0);

  return {
    planKey,
    branchName: branch.branchName.trim(),
    requestedBranch,
    phased: input.phased ?? isTestsaurusPhasedPlan(input.document.env),
    phases,
  };
}

export interface PlanJobRoute {
  phase: string;
  name: string;
}

export type PlanRoutingIndex =
  | { previewable: false }
  | {
      previewable: true;
      branchName: string;
      requestedBranch: string;
      jobs: Array<{ phase: string; name: string; routingGroups: number[][] }>;
    };

/** @deprecated Use caseMatchesRoutingGroups. */
export function tagsIntersect(left: number[], right: number[]): boolean {
  if (!left.length || !right.length) return false;
  const rightSet = new Set(right);
  return left.some((tagId) => rightSet.has(tagId));
}

export function resolveExecutionPlanRoutingGroups(job: ExecutionPlanJob): number[][] {
  if (job.routingGroups?.length) return job.routingGroups;
  if (job.routingTagIds?.length) return job.routingTagIds.map((tagId) => [tagId]);
  return [];
}

export function caseTagIds(testCase: { tags?: { id: number }[] }): number[] {
  return (testCase.tags ?? []).map((tag) => tag.id);
}

export function buildPlanRoutingIndex(summary: ExecutionPlanSummary | null): PlanRoutingIndex | null {
  if (!summary) return null;

  const jobs: Array<{ phase: string; name: string; routingGroups: number[][] }> = [];
  for (const phase of summary.phases) {
    for (const job of phase.jobs) {
      const routingGroups = resolveExecutionPlanRoutingGroups(job);
      if (!jobHasRoutingGroups(routingGroups)) return { previewable: false };
      jobs.push({ phase: phase.phase, name: job.name, routingGroups });
    }
  }

  if (!jobs.length) return { previewable: false };

  return {
    previewable: true,
    branchName: summary.branchName,
    requestedBranch: summary.requestedBranch,
    jobs,
  };
}

export function planRoutesForCase(
  index: PlanRoutingIndex | null | undefined,
  testCase: { tags?: { id: number }[] },
): PlanJobRoute[] {
  if (!index?.previewable) return [];
  const caseIds = caseTagIds(testCase);
  return index.jobs
    .filter((job) => caseMatchesRoutingGroups(job.routingGroups, caseIds))
    .map(({ phase, name }) => ({ phase, name }));
}

export function summarizePlanRoutingSelection(
  index: PlanRoutingIndex | null | undefined,
  selectedCases: { tags?: { id: number }[] }[],
): { selected: number; willRun: number; notRouted: number } | null {
  if (!index?.previewable) return null;

  let willRun = 0;
  let notRouted = 0;
  for (const testCase of selectedCases) {
    if (planRoutesForCase(index, testCase).length) willRun += 1;
    else notRouted += 1;
  }

  return {
    selected: selectedCases.length,
    willRun,
    notRouted,
  };
}

export function countPlanRoutingCoverage(
  index: PlanRoutingIndex | null | undefined,
  testCases: { tags?: { id: number }[] }[],
): { inPlan: number; notInPlan: number } | null {
  if (!index?.previewable) return null;

  let inPlan = 0;
  let notInPlan = 0;
  for (const testCase of testCases) {
    if (planRoutesForCase(index, testCase).length) inPlan += 1;
    else notInPlan += 1;
  }

  return { inPlan, notInPlan };
}

export interface PlanDispatchExecutableRef {
  testCaseId: number;
  tcRefId: string | null;
  tagIds: number[];
}

export interface PlanDispatchOutlineSource {
  testCaseId: number;
  rowCount: number;
}

function parseOutlineRefToken(tcRefId: string): { refId: string; outlineIdx: number | null } {
  const trimmed = tcRefId.trim().replace(/^@/, '');
  const hash = trimmed.lastIndexOf('#');
  if (hash >= 0) {
    const refId = trimmed.slice(0, hash);
    const outlineIdx = Number(trimmed.slice(hash + 1));
    return { refId, outlineIdx: Number.isInteger(outlineIdx) ? outlineIdx : null };
  }
  return { refId: trimmed, outlineIdx: null };
}

/** Compiles comma-separated runner ref tokens for one job from selected executable rows. */
export function compileJobPlanRefsForJob(
  routingGroups: number[][],
  executables: PlanDispatchExecutableRef[],
  outlineSources: PlanDispatchOutlineSource[],
): string {
  if (!jobHasRoutingGroups(routingGroups)) return '';

  const sourceRowCount = new Map(outlineSources.map((entry) => [entry.testCaseId, entry.rowCount]));
  const byCase = new Map<number, PlanDispatchExecutableRef[]>();
  for (const row of executables) {
    if (!caseMatchesRoutingGroups(routingGroups, row.tagIds)) continue;
    const group = byCase.get(row.testCaseId) ?? [];
    group.push(row);
    byCase.set(row.testCaseId, group);
  }

  const refs: string[] = [];
  for (const group of byCase.values()) {
    const outlineRows = group.filter((row) => {
      const parsed = row.tcRefId ? parseOutlineRefToken(row.tcRefId) : null;
      return parsed?.outlineIdx != null;
    });
    if (!outlineRows.length) {
      const ref = group.find((row) => row.tcRefId)?.tcRefId;
      if (ref) refs.push(ref);
      continue;
    }

    const testCaseId = group[0].testCaseId;
    const selectedIndexes = new Set(
      outlineRows
        .map((row) => (row.tcRefId ? parseOutlineRefToken(row.tcRefId).outlineIdx : null))
        .filter((value): value is number => value != null),
    );
    const sourceRows = sourceRowCount.get(testCaseId) ?? 0;
    const allRowsSelected = sourceRows > 0 &&
      sourceRows === selectedIndexes.size &&
      [...selectedIndexes].every((index) => index >= 0 && index < sourceRows);
    if (allRowsSelected) {
      const firstChild = outlineRows.find((row) => row.tcRefId);
      const ref = firstChild ? parseOutlineRefToken(firstChild.tcRefId!).refId : null;
      if (ref) refs.push(ref);
    } else {
      refs.push(...outlineRows.map((row) => row.tcRefId).filter((ref): ref is string => Boolean(ref)));
    }
  }

  return [...new Set(refs)].join(',');
}

export function applyCompiledRefsToDocument(
  document: JobPlanDocument,
  branchName: string,
  refsByJobName: Record<string, string>,
): JobPlanDocument {
  const branch = document.branches.find((entry) => entry.branchName.trim() === branchName.trim());
  if (!branch) return document;

  return {
    ...document,
    branches: document.branches.map((entry) => {
      if (entry.branchName.trim() !== branch.branchName.trim()) return entry;
      return {
        ...entry,
        jobs: entry.jobs.map((job) => {
          const refs = refsByJobName[job.name.trim()];
          if (refs == null) return job;
          const env = job.env.filter((row) => row.key !== JOB_PLAN_TESTSAURUS_REFS_KEY);
          return {
            ...job,
            env: [...env, { key: JOB_PLAN_TESTSAURUS_REFS_KEY, value: refs }],
          };
        }),
      };
    }),
  };
}
