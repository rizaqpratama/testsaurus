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
  /**
   * Job env. `NV_QA_TAGS` is the job bucket (legacy BDD tags or ref ids, e.g. `oc and api`
   * or `POC-1 or POC-2`). Test-run case selection is a separate filter on dispatch.
   */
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
  'NV_QA_TAGS',
  'NV_SYSTEM_ID',
] as const;

export const JOB_PLAN_PHASES = ['P0', 'P1', 'P2', 'P3', 'P4'] as const;

/** Export-only plan env key. Present on dispatched YAML, stripped on import. */
export const JOB_PLAN_TESTSAURUS_PLAN_KEY = 'NV_QA_TESTSAURUS_PLAN';

export const JOB_PLAN_AUTOMATION_MODE_KEY = 'NV_QA_AUTOMATION_MODE';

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
          ...(queue ? { queue } : {}),
          env: job.env
            .filter((entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY)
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
