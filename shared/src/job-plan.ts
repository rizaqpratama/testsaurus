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
  /** Testsaurus tags that route selected cases into this job. */
  tagIds: number[];
  /** Per-job env (`NV_SYSTEM_ID`, `NV_QA_TEST_DATA`, …). Routing uses `tagIds`, not env. */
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

/** Drop legacy JSON fields (e.g. removed `testCaseIds`) from stored plans on read. */
export function sanitizeJobPlanDocument(document: JobPlanDocument): JobPlanDocument {
  return {
    dialect: document.dialect,
    id: document.id,
    name: document.name,
    env: document.env.map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
    branches: document.branches.map((branch) => ({
      branchName: branch.branchName,
      ...(branch.automationMode ? { automationMode: branch.automationMode } : {}),
      jobs: branch.jobs.map((job) => {
        const queue = job.queue?.trim();
        return {
          name: job.name,
          phase: job.phase,
          tagIds: [...(job.tagIds ?? [])],
          ...(queue ? { queue } : {}),
          env: job.env
            .filter((entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY
              && entry.key !== JOB_PLAN_LEGACY_TAGS_KEY)
            .map((entry) => ({ key: entry.key, value: entry.value ?? '' })),
        };
      }),
    })),
  };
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
  queue?: string;
  routingTagIds: number[];
  routingTagNames: string[];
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
    const queue = job.queue?.trim();
    const compiledRefs = input.compiledRefsByJobName?.[job.name.trim()];
    const executionJob: ExecutionPlanJob = {
      name: job.name,
      phase,
      routingTagIds: [...(job.tagIds ?? [])],
      routingTagNames: resolveTagNames(job.tagIds ?? [], input.tagNameById),
      automationMode: readJobAutomationMode(job, branch, input.document.env),
      ...(queue ? { queue } : {}),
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
      routesByTagId: Record<number, PlanJobRoute[]>;
    };

export function tagsIntersect(left: number[], right: number[]): boolean {
  if (!left.length || !right.length) return false;
  const rightSet = new Set(right);
  return left.some((tagId) => rightSet.has(tagId));
}

export function caseTagIds(testCase: { tags?: { id: number }[] }): number[] {
  return (testCase.tags ?? []).map((tag) => tag.id);
}

export function buildPlanRoutingIndex(summary: ExecutionPlanSummary | null): PlanRoutingIndex | null {
  if (!summary) return null;

  const routesByTagId: Record<number, PlanJobRoute[]> = {};
  let hasRoutableJob = false;

  for (const phase of summary.phases) {
    for (const job of phase.jobs) {
      if (!job.routingTagIds.length) return { previewable: false };
      hasRoutableJob = true;
      for (const tagId of job.routingTagIds) {
        if (!routesByTagId[tagId]) routesByTagId[tagId] = [];
        routesByTagId[tagId].push({ phase: phase.phase, name: job.name });
      }
    }
  }

  if (!hasRoutableJob) return { previewable: false };

  return {
    previewable: true,
    branchName: summary.branchName,
    requestedBranch: summary.requestedBranch,
    routesByTagId,
  };
}

export function planRoutesForCase(
  index: PlanRoutingIndex | null | undefined,
  testCase: { tags?: { id: number }[] },
): PlanJobRoute[] {
  if (!index?.previewable) return [];
  const seen = new Set<string>();
  const routes: PlanJobRoute[] = [];
  for (const tag of testCase.tags ?? []) {
    for (const route of index.routesByTagId[tag.id] ?? []) {
      const key = `${route.phase}::${route.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      routes.push(route);
    }
  }
  return routes;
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
  jobTagIds: number[],
  executables: PlanDispatchExecutableRef[],
  outlineSources: PlanDispatchOutlineSource[],
): string {
  if (!jobTagIds.length) return '';

  const sourceRowCount = new Map(outlineSources.map((entry) => [entry.testCaseId, entry.rowCount]));
  const byCase = new Map<number, PlanDispatchExecutableRef[]>();
  for (const row of executables) {
    if (!tagsIntersect(jobTagIds, row.tagIds)) continue;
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
