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

export const JOB_PLAN_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const JOB_PLAN_PLAN_ENV_SUGGESTIONS = [
  'NV_QA_BUILD_NAME',
  'NV_QA_PROJECT_ID',
  'MAX_PARALLEL',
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
  'NV_QA_PARALLEL',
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

/** Plan-level env keys that may be left empty (omitted from saved YAML when blank). */
export const JOB_PLAN_OPTIONAL_PLAN_ENV_KEYS = [
  'NV_QA_MOBILE_APP_URL',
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
/** Managed protocol marker for new builds; not a user preference. */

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
    'MAX_PARALLEL',
    'NV_QA_PRIORITY',
  ],
  web: [
    'NV_QA_BUILD_NAME',
    'MAX_PARALLEL',
    'NV_QA_PRIORITY',
  ],
  mobile: [
    'NV_QA_BUILD_NAME',
    'MAX_PARALLEL',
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
    { key: 'MAX_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' },
  ],
  web: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'MAX_PARALLEL', value: '1' },
    { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' },
  ],
  mobile: [
    { key: 'NV_QA_BUILD_NAME', value: 'qa' },
    { key: 'MAX_PARALLEL', value: '1' },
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
    { key: 'NV_QA_PARALLEL', value: '1' },
  ],
  web: [
    { key: 'NV_SYSTEM_ID', value: '' },
    { key: 'NV_QA_TEST_DATA', value: '' },
    { key: 'NV_QA_PARALLEL', value: '1' },
  ],
  mobile: [
    { key: 'NV_SYSTEM_ID', value: '' },
    { key: 'NV_QA_TEST_DATA', value: '' },
    { key: 'NV_QA_PARALLEL', value: '1' },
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

export function isValidJobPlanParallelism(value: string): boolean {
  return /^[1-9][0-9]*$/.test(value.trim()) && Number.isSafeInteger(Number(value));
}

/** Move legacy plan-wide worker defaults to jobs without treating them as host concurrency. */
export function normalizeJobPlanConcurrency<T extends { env: JobPlanEnvEntry[] }>(
  planEnv: JobPlanEnvEntry[],
  jobs: T[],
): { planEnv: JobPlanEnvEntry[]; jobs: T[] } {
  const legacyWorkers = planEnv.find((entry) => entry.key === 'NV_QA_PARALLEL');
  if (!legacyWorkers) return { planEnv, jobs };
  const env = planEnv.filter((entry) => entry.key !== 'NV_QA_PARALLEL');
  return {
    planEnv: env,
    jobs: jobs.map((job) => ({
      ...job,
      env: job.env.some((entry) => entry.key === 'NV_QA_PARALLEL')
        ? job.env
        : [...job.env, { key: 'NV_QA_PARALLEL', value: legacyWorkers.value }],
    })),
  };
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
  if (marker) next = upsertEnvEntry(next, marker.key, marker.value);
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

export function finalizePlanEnvForSave(
  env: JobPlanEnvEntry[],
  mode: JobPlanAutomationMode,
  projectId: string,
): JobPlanEnvEntry[] {
  const optional = new Set<string>(JOB_PLAN_OPTIONAL_PLAN_ENV_KEYS);
  const normalized = applyAutomationModeToPlanEnv(env, mode, { projectId });
  return normalized.filter((entry) => !optional.has(entry.key) || entry.value.trim());
}

/** Apply plan + job env defaults when automation mode changes on a full document draft. */
export function applyAutomationModeToDocument(
  document: JobPlanDocument,
  mode: JobPlanAutomationMode,
): JobPlanDocument {
  const sourceBranch = document.branches[0];
  const concurrency = normalizeJobPlanConcurrency(document.env, sourceBranch?.jobs ?? []);
  document = { ...document, env: concurrency.planEnv };
  const branch = sourceBranch ? { ...sourceBranch, jobs: concurrency.jobs } : undefined;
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
  const selectedBranch = selectPrimaryJobPlanBranch(document);
  const concurrency = normalizeJobPlanConcurrency(document.env, selectedBranch.jobs);
  const branch = { ...selectedBranch, jobs: concurrency.jobs };
  document = { ...document, env: concurrency.planEnv };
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
  routingGroups?: number[][];
  routingGroupLabels?: string[];
  /** Flat union of all routing tag ids. */
  routingTagIds?: number[];
  /** @deprecated Prefer routingGroupLabels. Kept for older execution snapshots. */
  routingTagNames?: string[];
  /** Selected assignments before dispatch (run-scoped layout). */
  assignedCaseCount?: number;
  /** Present on dispatched snapshots when refs were compiled onto the job. */
  compiledCaseCount?: number;
  automationMode: JobPlanAutomationMode;
}

export interface JobAssignment {
  testCaseId: number;
  /** Omitted or empty means all selected rows for that case. */
  rowIndexes?: number[];
}

export interface ExecutionLayoutJob {
  /** Stable identity used by the editor while jobs move between phases. */
  id?: string;
  name: string;
  /** Stable phase reference for layouts created with the phase editor. */
  phaseId?: string;
  /** Legacy phase label retained for old saved layouts and YAML imports. */
  phase: string;
  env: JobPlanEnvEntry[];
  assignments: JobAssignment[];
}

export interface ExecutionLayoutPhase {
  id: string;
  name: string;
}

export interface ExecutionLayout {
  planKey: string;
  planEnv: JobPlanEnvEntry[];
  /** Ordered phase list. Missing on legacy saved layouts. */
  phases?: ExecutionLayoutPhase[];
  jobs: ExecutionLayoutJob[];
}

export interface LayoutSelectionSlot {
  testCaseId: number;
  outlineIdx: number | null;
}

export interface LayoutValidationIssue {
  kind:
    | 'invalid-plan-key'
    | 'no-jobs'
    | 'no-phases'
    | 'empty-phase'
    | 'empty-job'
    | 'invalid-phase'
    | 'duplicate-job-name'
    | 'duplicate-job-id'
    | 'invalid-assignment'
    | 'duplicate-assignment'
    | 'unassigned'
    | 'missing-job-env'
    | 'invalid-env';
  message: string;
  jobName?: string;
  testCaseId?: number;
}

export interface ExecutionPlanPhase {
  phase: string;
  jobs: ExecutionPlanJob[];
}

export interface ExecutionPlanSummary {
  explicitPhaseOrder?: boolean;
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

export function orderedPhasesFromJobs(jobs: JobPlanJob[], preserveInputOrder = false): string[] {
  const present = new Set(jobs.map((job) => normalizeJobPhase(job.phase)));
  if (preserveInputOrder) return [...present];
  const known = JOB_PLAN_PHASES.filter((phase) => present.has(phase));
  const extra = [...present].filter(
    (phase) => !JOB_PLAN_PHASES.includes(phase as (typeof JOB_PLAN_PHASES)[number]),
  );
  return [...known, ...extra];
}

function legacyPhaseId(name: string): string {
  return `legacy:${encodeURIComponent(name)}`;
}

/** Normalize older layouts that stored phase labels directly on jobs. */
export function normalizeExecutionLayout(layout: ExecutionLayout): ExecutionLayout {
  const concurrency = normalizeJobPlanConcurrency(layout.planEnv, layout.jobs);
  layout = { ...layout, ...concurrency };
  const legacyNames = orderedPhasesFromJobs(layout.jobs);
  const phases = layout.phases?.length
    ? layout.phases.map((phase) => ({ id: phase.id, name: phase.name.trim() }))
    : legacyNames.map((name) => ({ id: legacyPhaseId(name), name }));
  const phasesById = new Map(phases.map((phase) => [phase.id, phase]));
  const phasesByName = new Map(phases.map((phase) => [phase.name, phase]));
  const nextPhases = [...phases];
  const jobs = layout.jobs.map((job, index) => {
    const phase = (job.phaseId && phasesById.get(job.phaseId))
      ?? phasesByName.get(normalizeJobPhase(job.phase));
    const id = job.id?.trim() || `legacy-job:${index}:${encodeURIComponent(job.name.trim())}`;
    if (phase) return { ...job, id, phase: phase.name, phaseId: phase.id };

    const name = normalizeJobPhase(job.phase);
    const added = { id: legacyPhaseId(name), name };
    nextPhases.push(added);
    phasesById.set(added.id, added);
    phasesByName.set(added.name, added);
    return { ...job, id, phase: name, phaseId: added.id };
  });
  return { ...layout, phases: nextPhases, jobs };
}

export function executionLayoutPhaseName(layout: ExecutionLayout, job: ExecutionLayoutJob): string {
  return layout.phases?.find((phase) => phase.id === job.phaseId)?.name ?? normalizeJobPhase(job.phase);
}

function orderedExecutionLayoutJobs(layout: ExecutionLayout): ExecutionLayoutJob[] {
  const normalized = normalizeExecutionLayout(layout);
  const phaseIndex = new Map((normalized.phases ?? []).map((phase, index) => [phase.id, index]));
  return normalized.jobs
    .map((job, originalIndex) => ({ job, originalIndex }))
    .sort((left, right) =>
      (phaseIndex.get(left.job.phaseId ?? '') ?? Number.MAX_SAFE_INTEGER)
        - (phaseIndex.get(right.job.phaseId ?? '') ?? Number.MAX_SAFE_INTEGER)
      || left.originalIndex - right.originalIndex,
    )
    .map(({ job }) => job);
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
    const routingGroups = normalizeJobRoutingGroups(job);
    const routingTagIds = flattenRoutingGroupTagIds(routingGroups);
    const compiledRefs = input.compiledRefsByJobName?.[job.name.trim()];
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

  const explicitOrder = input.document.env.find((entry) => entry.key === 'NV_QA_TESTSAURUS_PHASE_ORDER');
  const configuredOrder: string[] | null = explicitOrder ? JSON.parse(explicitOrder.value) : null;
  if (configuredOrder && (!Array.isArray(configuredOrder) || configuredOrder.some((phase) => typeof phase !== 'string') || new Set(configuredOrder).size !== configuredOrder.length)) throw new Error('Invalid explicit phase order');
  const phaseOrder = configuredOrder
    ? [...new Set([...configuredOrder, ...jobsByPhase.keys()])]
    : orderedPhasesFromJobs(branch.jobs, isTestsaurusPhasedPlan(input.document.env));
  const phases = phaseOrder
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
    explicitPhaseOrder: !!configuredOrder,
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

export function buildDefaultExecutionLayout(
  projectId: string,
  mode: JobPlanAutomationMode = 'api',
  planKey = 'run-plan',
): ExecutionLayout {
  const planEnv = applyAutomationModeToPlanEnv([], mode, { projectId });
  planEnv.push({ key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' });
  return {
    planKey,
    planEnv,
    phases: [{ id: 'phase-1', name: 'P2' }],
    jobs: [{
      name: 'Job 1',
      phaseId: 'phase-1',
      phase: 'P2',
      env: applyAutomationModeToJobEnv([], mode),
      assignments: [],
    }],
  };
}

export function finalizeExecutionLayoutForSave(
  layout: ExecutionLayout,
  projectId: string,
  mode: JobPlanAutomationMode,
): ExecutionLayout {
  const normalized = normalizeExecutionLayout(layout);
  const phases = normalized.phases ?? [];
  const phaseNameById = new Map(phases.map((phase) => [phase.id, phase.name]));
  const planEnv = finalizePlanEnvForSave(normalized.planEnv, mode, projectId);
  const hasMarker = planEnv.some((entry) => entry.key === JOB_PLAN_TESTSAURUS_PLAN_KEY);
  const nextPlanEnv = hasMarker
    ? planEnv
    : [...planEnv, { key: JOB_PLAN_TESTSAURUS_PLAN_KEY, value: '1' }];
  return {
    planKey: layout.planKey.trim(),
    planEnv: nextPlanEnv,
    phases: phases.map((phase) => ({ ...phase })),
    jobs: orderedExecutionLayoutJobs(normalized).map((job) => ({
      ...job,
      name: job.name.trim(),
      phase: phaseNameById.get(job.phaseId ?? '') ?? normalizeJobPhase(job.phase),
      env: finalizeJobEnvForSave(job.env, mode),
      assignments: job.assignments.map((assignment) => ({
        testCaseId: assignment.testCaseId,
        ...(assignment.rowIndexes?.length ? { rowIndexes: [...assignment.rowIndexes] } : {}),
      })),
    })),
  };
}

export function executionLayoutToJobPlanDocument(
  layout: ExecutionLayout,
  projectId: string,
  branch: string,
): JobPlanDocument {
  const normalized = normalizeExecutionLayout(layout);
  const mode = readPlanAutomationMode(layout.planEnv);
  return {
    dialect: 'python',
    id: projectId,
    name: layout.planKey.trim(),
    env: normalized.planEnv.map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
    branches: [{
      branchName: branch.trim() || 'master',
      automationMode: mode,
      jobs: orderedExecutionLayoutJobs(normalized).map((job) => ({
        name: job.name.trim(),
        phase: executionLayoutPhaseName(normalized, job),
        env: job.env
          .filter((entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY
            && entry.key !== JOB_PLAN_LEGACY_TAGS_KEY)
          .map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
      })),
    }],
  };
}

export function buildLayoutSelectionSlots(
  testCaseIds: number[],
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
  outlineRowCountByCase: Record<number, number>,
): LayoutSelectionSlot[] {
  const selected = new Set(testCaseIds);
  const slots: LayoutSelectionSlot[] = [];
  for (const testCaseId of testCaseIds) {
    if (!selected.has(testCaseId)) continue;
    const rowCount = outlineRowCountByCase[testCaseId] ?? 0;
    if (rowCount > 0) {
      const selection = outlineSelections.find((entry) => entry.testCaseId === testCaseId);
      const indexes = selection?.rowIndexes?.length
        ? selection.rowIndexes
        : [...Array(rowCount).keys()];
      for (const outlineIdx of indexes) {
        slots.push({ testCaseId, outlineIdx });
      }
      continue;
    }
    slots.push({ testCaseId, outlineIdx: null });
  }
  return slots;
}

function layoutSlotKey(slot: LayoutSelectionSlot): string {
  return `${slot.testCaseId}:${slot.outlineIdx ?? 'scenario'}`;
}

function assignmentCoversSlot(
  assignment: JobAssignment,
  slot: LayoutSelectionSlot,
  allowedRowIndexes: number[] | null,
): boolean {
  if (assignment.testCaseId !== slot.testCaseId) return false;
  if (slot.outlineIdx == null) return true;
  const explicit = assignment.rowIndexes;
  if (explicit?.length) return explicit.includes(slot.outlineIdx);
  if (allowedRowIndexes?.length) return allowedRowIndexes.includes(slot.outlineIdx);
  return true;
}

export function countLayoutAssignmentSlots(
  assignments: JobAssignment[],
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): number {
  let count = 0;
  for (const assignment of assignments) {
    const rowCount = outlineRowCountByCase[assignment.testCaseId] ?? 0;
    if (rowCount > 0) {
      const selection = outlineSelections.find((entry) => entry.testCaseId === assignment.testCaseId);
      const allowed = selection?.rowIndexes?.length ? selection.rowIndexes : [...Array(rowCount).keys()];
      if (assignment.rowIndexes?.length) {
        count += assignment.rowIndexes.filter((index) => allowed.includes(index)).length;
      } else {
        count += allowed.length;
      }
      continue;
    }
    count += 1;
  }
  return count;
}

export function validateExecutionLayoutAgainstSelection(input: {
  layout: ExecutionLayout;
  testCaseIds: number[];
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>;
  outlineRowCountByCase: Record<number, number>;
}): LayoutValidationIssue[] {
  const issues: LayoutValidationIssue[] = [];
  const { layout, testCaseIds, outlineSelections, outlineRowCountByCase } = input;
  const planKey = layout.planKey.trim();
  if (!planKey || !JOB_PLAN_KEY_PATTERN.test(planKey)) {
    issues.push({ kind: 'invalid-plan-key', message: 'Plan key is required and must match the job plan key pattern.' });
  }
  if (!layout.jobs.length) {
    issues.push({ kind: 'no-jobs', message: 'At least one job is required.' });
  }

  const normalized = normalizeExecutionLayout(layout);
  const phases = normalized.phases ?? [];
  const maxParallel = normalized.planEnv.find((entry) => entry.key === 'MAX_PARALLEL');
  if (maxParallel && !isValidJobPlanParallelism(maxParallel.value)) {
    issues.push({ kind: 'invalid-env', message: 'MAX_PARALLEL must be a positive integer.' });
  }
  if (!phases.length) {
    issues.push({ kind: 'no-phases', message: 'At least one phase is required.' });
  }
  const phaseIds = new Set<string>();
  const phaseNames = new Set<string>();
  for (const phase of phases) {
    const name = phase.name.trim();
    if (!phase.id.trim() || !name) {
      issues.push({ kind: 'invalid-phase', message: 'Every phase must have an id and a name.' });
      continue;
    }
    if (phaseIds.has(phase.id) || phaseNames.has(name.toLowerCase())) {
      issues.push({ kind: 'invalid-phase', message: `Phase name "${name}" is duplicated.` });
    }
    phaseIds.add(phase.id);
    phaseNames.add(name.toLowerCase());
    if (!normalized.jobs.some((job) => job.phaseId === phase.id)) {
      issues.push({ kind: 'empty-phase', message: `Phase "${name}" has no jobs.` });
    }
  }

  const jobNames = new Set<string>();
  const jobIds = new Set<string>();
  for (const job of normalized.jobs) {
    if (jobIds.has(job.id!)) issues.push({ kind: 'duplicate-job-id', message: `Job identity "${job.id}" is duplicated.`, jobName: job.name });
    jobIds.add(job.id!);
    const name = job.name.trim();
    if (!name) {
      issues.push({ kind: 'duplicate-job-name', message: 'Every job must have a name.', jobName: job.name });
      continue;
    }
    if (jobNames.has(name)) {
      issues.push({ kind: 'duplicate-job-name', message: `Job name "${name}" is duplicated.`, jobName: name });
    }
    jobNames.add(name);

    if (!job.phaseId || !phaseIds.has(job.phaseId)) {
      issues.push({ kind: 'invalid-phase', message: `Job "${name}" must belong to a configured phase.`, jobName: name });
    }
    if (!job.assignments.length) {
      issues.push({ kind: 'empty-job', message: `Job "${name}" has no scenario assignments.`, jobName: name });
    }

    const mode = readPlanAutomationMode(layout.planEnv);
    for (const requiredKey of JOB_PLAN_REQUIRED_JOB_ENV_KEYS) {
      const value = job.env.find((entry) => entry.key === requiredKey)?.value.trim();
      if (!value) {
        issues.push({
          kind: 'missing-job-env',
          message: `${name}: ${requiredKey} is required.`,
          jobName: name,
        });
      }
    }
    const workers = job.env.find((entry) => entry.key === 'NV_QA_PARALLEL');
    if (workers && !isValidJobPlanParallelism(workers.value)) {
      issues.push({ kind: 'invalid-env', message: `${name}: NV_QA_PARALLEL must be a positive integer.`, jobName: name });
    }
    void mode;
  }

  const selectedIds = new Set(testCaseIds);
  const slots = buildLayoutSelectionSlots(testCaseIds, outlineSelections, outlineRowCountByCase);
  const covered = new Map<string, string>();

  for (const job of normalized.jobs) {
    const jobName = job.name.trim();
    for (const assignment of job.assignments) {
      if (!selectedIds.has(assignment.testCaseId)) {
        issues.push({
          kind: 'invalid-assignment',
          message: `Job "${jobName}" assigns test case #${assignment.testCaseId}, which is not selected.`,
          jobName,
          testCaseId: assignment.testCaseId,
        });
        continue;
      }

      const rowCount = outlineRowCountByCase[assignment.testCaseId] ?? 0;
      const selection = outlineSelections.find((entry) => entry.testCaseId === assignment.testCaseId);
      const allowedRows = rowCount > 0
        ? (selection?.rowIndexes?.length ? selection.rowIndexes : [...Array(rowCount).keys()])
        : null;

      if (assignment.rowIndexes?.length && rowCount > 0) {
        for (const index of assignment.rowIndexes) {
          if (!allowedRows?.includes(index)) {
            issues.push({
              kind: 'invalid-assignment',
              message: `Job "${jobName}" assigns outline row ${index} for test case #${assignment.testCaseId}, which is not selected.`,
              jobName,
              testCaseId: assignment.testCaseId,
            });
          }
        }
      }

      for (const slot of slots) {
        if (!assignmentCoversSlot(assignment, slot, allowedRows)) continue;
        const key = layoutSlotKey(slot);
        const previous = covered.get(key);
        if (previous) {
          issues.push({
            kind: 'duplicate-assignment',
            message: `Test case #${slot.testCaseId}${slot.outlineIdx != null ? ` row ${slot.outlineIdx}` : ''} is assigned to both "${previous}" and "${jobName}".`,
            jobName,
            testCaseId: slot.testCaseId,
          });
        } else {
          covered.set(key, jobName);
        }
      }
    }
  }

  for (const slot of slots) {
    if (!covered.has(layoutSlotKey(slot))) {
      issues.push({
        kind: 'unassigned',
        message: `Test case #${slot.testCaseId}${slot.outlineIdx != null ? ` row ${slot.outlineIdx}` : ''} is selected but not assigned to any job.`,
        testCaseId: slot.testCaseId,
      });
    }
  }

  return issues;
}

export interface LayoutAssignmentSummary {
  selectedSlotCount: number;
  assignedSlotCount: number;
  unassignedSlotCount: number;
  assignedByJob: Array<{ jobIndex: number; jobName: string; count: number }>;
}

export interface GroupedLayoutValidationIssue {
  kind: LayoutValidationIssue['kind'];
  message: string;
  count?: number;
  examples?: string[];
}

function allowedOutlineRowsForCase(
  testCaseId: number,
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): number[] | null {
  const rowCount = outlineRowCountByCase[testCaseId] ?? 0;
  if (rowCount <= 0) return null;
  const selection = outlineSelections.find((entry) => entry.testCaseId === testCaseId);
  return selection?.rowIndexes?.length ? selection.rowIndexes : [...Array(rowCount).keys()];
}

function removeSlotFromJobAssignments(
  assignments: JobAssignment[],
  slot: LayoutSelectionSlot,
  allowedRows: number[] | null,
): JobAssignment[] {
  return assignments.flatMap((assignment) => {
    if (!assignmentCoversSlot(assignment, slot, allowedRows)) return [assignment];
    if (slot.outlineIdx == null) return [];
    const explicit = assignment.rowIndexes?.length
      ? [...assignment.rowIndexes]
      : (allowedRows ? [...allowedRows] : []);
    const nextRows = explicit.filter((index) => index !== slot.outlineIdx);
    if (!nextRows.length) return [];
    if (allowedRows && nextRows.length === allowedRows.length) {
      return [{ testCaseId: assignment.testCaseId }];
    }
    return [{ testCaseId: assignment.testCaseId, rowIndexes: nextRows }];
  });
}

function addSlotToJobAssignments(
  assignments: JobAssignment[],
  slot: LayoutSelectionSlot,
  allowedRows: number[] | null,
): JobAssignment[] {
  const existing = assignments.find((assignment) => assignment.testCaseId === slot.testCaseId);
  if (slot.outlineIdx == null) {
    if (existing) return assignments;
    return [...assignments, { testCaseId: slot.testCaseId }];
  }
  const without = assignments.filter((assignment) => assignment.testCaseId !== slot.testCaseId);
  const currentRows = existing?.rowIndexes?.length
    ? [...existing.rowIndexes]
    : (existing && allowedRows ? [...allowedRows] : []);
  const nextRows = [...new Set([...currentRows, slot.outlineIdx])].sort((left, right) => left - right);
  if (allowedRows && nextRows.length === allowedRows.length) {
    return [...without, { testCaseId: slot.testCaseId }];
  }
  return [...without, { testCaseId: slot.testCaseId, rowIndexes: nextRows }];
}

export function formatLayoutSlotLabel(
  slot: LayoutSelectionSlot,
  refId?: string | null,
): string {
  const base = refId?.trim() || `#${slot.testCaseId}`;
  return slot.outlineIdx != null ? `${base} · row ${slot.outlineIdx + 1}` : base;
}

export function findLayoutSlotJobIndex(
  layout: ExecutionLayout,
  slot: LayoutSelectionSlot,
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): number | null {
  for (let jobIndex = 0; jobIndex < layout.jobs.length; jobIndex += 1) {
    const allowedRows = allowedOutlineRowsForCase(slot.testCaseId, outlineRowCountByCase, outlineSelections);
    for (const assignment of layout.jobs[jobIndex].assignments) {
      if (assignmentCoversSlot(assignment, slot, allowedRows)) return jobIndex;
    }
  }
  return null;
}

export function summarizeLayoutAssignments(input: {
  layout: ExecutionLayout;
  testCaseIds: number[];
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>;
  outlineRowCountByCase: Record<number, number>;
}): LayoutAssignmentSummary {
  const slots = buildLayoutSelectionSlots(
    input.testCaseIds,
    input.outlineSelections,
    input.outlineRowCountByCase,
  );
  const covered = new Map<string, string>();
  for (const job of input.layout.jobs) {
    const jobName = job.name.trim() || job.name;
    for (const assignment of job.assignments) {
      const allowedRows = allowedOutlineRowsForCase(
        assignment.testCaseId,
        input.outlineRowCountByCase,
        input.outlineSelections,
      );
      for (const slot of slots) {
        if (!assignmentCoversSlot(assignment, slot, allowedRows)) continue;
        const key = layoutSlotKey(slot);
        if (!covered.has(key)) covered.set(key, jobName);
      }
    }
  }

  return {
    selectedSlotCount: slots.length,
    assignedSlotCount: covered.size,
    unassignedSlotCount: slots.length - covered.size,
    assignedByJob: input.layout.jobs.map((job, jobIndex) => ({
      jobIndex,
      jobName: job.name.trim() || job.name,
      count: slots.filter((slot) => covered.get(layoutSlotKey(slot)) === (job.name.trim() || job.name)).length,
    })),
  };
}

export function groupLayoutValidationIssues(
  issues: LayoutValidationIssue[],
  options?: { maxExamples?: number },
): GroupedLayoutValidationIssue[] {
  const maxExamples = options?.maxExamples ?? 3;
  const groupedKinds = new Set<LayoutValidationIssue['kind']>([
    'unassigned',
    'duplicate-assignment',
    'invalid-assignment',
  ]);
  const buckets = new Map<LayoutValidationIssue['kind'], LayoutValidationIssue[]>();
  const result: GroupedLayoutValidationIssue[] = [];

  for (const issue of issues) {
    if (!groupedKinds.has(issue.kind)) {
      result.push({ kind: issue.kind, message: issue.message, count: 1 });
      continue;
    }
    const bucket = buckets.get(issue.kind) ?? [];
    bucket.push(issue);
    buckets.set(issue.kind, bucket);
  }

  for (const [kind, bucket] of buckets) {
    if (kind === 'unassigned') {
      result.push({
        kind,
        count: bucket.length,
        message: `${bucket.length} executable scenario${bucket.length === 1 ? '' : 's'} not assigned to any job.`,
      });
      continue;
    }
    if (kind === 'duplicate-assignment') {
      result.push({
        kind,
        count: bucket.length,
        message: `${bucket.length} duplicate assignment${bucket.length === 1 ? '' : 's'} across jobs.`,
        examples: bucket.slice(0, maxExamples).map((issue) => issue.message),
      });
      continue;
    }
    result.push({
      kind,
      count: bucket.length,
      message: `${bucket.length} invalid assignment${bucket.length === 1 ? '' : 's'}.`,
      examples: bucket.slice(0, maxExamples).map((issue) => issue.message),
    });
  }

  return result;
}

export function assignLayoutSlotsToJob(
  layout: ExecutionLayout,
  jobIndex: number,
  slots: LayoutSelectionSlot[],
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): ExecutionLayout {
  if (jobIndex < 0 || jobIndex >= layout.jobs.length || !slots.length) return layout;
  const jobs = layout.jobs.map((job) => ({
    ...job,
    assignments: job.assignments.map((assignment): JobAssignment => ({
      testCaseId: assignment.testCaseId,
      ...(assignment.rowIndexes?.length
        ? { rowIndexes: [...assignment.rowIndexes] }
        : {}),
    })),
  }));

  for (const slot of slots) {
    const allowedRows = allowedOutlineRowsForCase(slot.testCaseId, outlineRowCountByCase, outlineSelections);
    for (let index = 0; index < jobs.length; index += 1) {
      if (index === jobIndex) {
        jobs[index] = {
          ...jobs[index],
          assignments: addSlotToJobAssignments(jobs[index].assignments, slot, allowedRows),
        };
      } else {
        jobs[index] = {
          ...jobs[index],
          assignments: removeSlotFromJobAssignments(jobs[index].assignments, slot, allowedRows),
        };
      }
    }
  }

  return { ...layout, jobs };
}

export function removeLayoutSlotsFromJob(
  layout: ExecutionLayout,
  jobIndex: number,
  slots: LayoutSelectionSlot[],
  outlineRowCountByCase: Record<number, number>,
  outlineSelections: Array<{ testCaseId: number; rowIndexes: number[] }>,
): ExecutionLayout {
  if (jobIndex < 0 || jobIndex >= layout.jobs.length || !slots.length) return layout;
  const jobs = [...layout.jobs];
  const job = {
    ...jobs[jobIndex],
    assignments: jobs[jobIndex].assignments.map((assignment): JobAssignment => ({
      testCaseId: assignment.testCaseId,
      ...(assignment.rowIndexes?.length
        ? { rowIndexes: [...assignment.rowIndexes] }
        : {}),
    })),
  };

  for (const slot of slots) {
    const allowedRows = allowedOutlineRowsForCase(slot.testCaseId, outlineRowCountByCase, outlineSelections);
    job.assignments = removeSlotFromJobAssignments(job.assignments, slot, allowedRows);
  }

  jobs[jobIndex] = job;
  return { ...layout, jobs };
}

/** Compiles comma-separated runner ref tokens for one job from explicit assignments. */
export function compileLayoutRefsForJob(
  assignments: JobAssignment[],
  executables: PlanDispatchExecutableRef[],
  outlineSources: PlanDispatchOutlineSource[],
): string {
  if (!assignments.length) return '';

  const assignmentByCase = new Map<number, JobAssignment>();
  for (const assignment of assignments) {
    assignmentByCase.set(assignment.testCaseId, assignment);
  }

  const byCase = new Map<number, PlanDispatchExecutableRef[]>();
  for (const row of executables) {
    const assignment = assignmentByCase.get(row.testCaseId);
    if (!assignment) continue;
    if (assignment.rowIndexes?.length) {
      const parsed = row.tcRefId ? parseOutlineRefToken(row.tcRefId) : null;
      if (parsed?.outlineIdx != null && !assignment.rowIndexes.includes(parsed.outlineIdx)) continue;
    }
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
    const assignment = assignmentByCase.get(testCaseId);
    const selectedIndexes = new Set(
      outlineRows
        .map((row) => (row.tcRefId ? parseOutlineRefToken(row.tcRefId).outlineIdx : null))
        .filter((value): value is number => value != null),
    );
    const sourceRows = outlineSources.find((entry) => entry.testCaseId === testCaseId)?.rowCount ?? 0;
    const allRowsSelected = sourceRows > 0 &&
      sourceRows === selectedIndexes.size &&
      [...selectedIndexes].every((index) => index >= 0 && index < sourceRows) &&
      (!assignment?.rowIndexes?.length || assignment.rowIndexes.length === sourceRows);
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

export function buildExecutionPlanSummaryFromLayout(input: {
  layout: ExecutionLayout;
  branch: string;
  compiledRefsByJobName?: Record<string, string>;
}): ExecutionPlanSummary | null {
  const requestedBranch = input.branch.trim();
  if (!requestedBranch) return null;
  const planKey = input.layout.planKey.trim();
  if (!planKey) return null;

  const layout = normalizeExecutionLayout(input.layout);
  const mode = readPlanAutomationMode(layout.planEnv);
  const jobsByPhase = new Map<string, ExecutionPlanJob[]>();
  for (const job of orderedExecutionLayoutJobs(layout)) {
    const phase = executionLayoutPhaseName(layout, job);
    const name = job.name.trim();
    const compiledRefs = input.compiledRefsByJobName?.[name];
    const executionJob: ExecutionPlanJob = {
      name,
      phase,
      automationMode: mode,
      assignedCaseCount: job.assignments.length,
      ...(compiledRefs != null ? { compiledCaseCount: countCompiledRefTokens(compiledRefs) } : {}),
    };
    const bucket = jobsByPhase.get(phase) ?? [];
    bucket.push(executionJob);
    jobsByPhase.set(phase, bucket);
  }

  const phases = (layout.phases ?? [])
    .map((phase) => ({
      phase: phase.name,
      jobs: jobsByPhase.get(phase.name) ?? [],
    }))
    .filter((entry) => entry.jobs.length > 0);

  return {
    planKey,
    branchName: requestedBranch,
    requestedBranch,
    phased: isTestsaurusPhasedPlan(input.layout.planEnv),
    phases,
  };
}
