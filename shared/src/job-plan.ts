/** DEMO-QAX shape: `id` is the runner project id and matches `NV_QA_PROJECT_ID`. */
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
  env: JobPlanEnvEntry[];
}

export interface JobPlanBranch {
  branchName: string;
  jobs: JobPlanJob[];
}

export interface JobPlanDocument {
  dialect?: JobPlanDialect;
  /** Runner project id. Written as YAML `id` and `NV_QA_PROJECT_ID`. */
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

export const JOB_PLAN_AUTOMATION_MODES = ['api', 'mobile', 'web'] as const;

export const JOB_PLAN_PHASES = ['P0', 'P1', 'P2', 'P3', 'P4'] as const;
