import { BadRequestException } from '@nestjs/common';
import type { JobPlanAutomationMode, JobPlanBranch, JobPlanDocument, JobPlanEnvEntry, JobPlanJob } from '@testsaurus/shared';
import {
  flattenRoutingGroupTagIds,
  isJobPlanAutomationMode,
  isValidJobPlanParallelism,
  JOB_PLAN_AUTOMATION_MODE_KEY,
  JOB_PLAN_KEY_PATTERN,
  JOB_PLAN_LEGACY_TAGS_KEY,
  JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
  JOB_PLAN_OPTIONAL_PLAN_ENV_KEYS,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  JOB_PLAN_TESTSAURUS_REFS_KEY,
  jobHasRoutingGroups,
  normalizeJobPlanConcurrency,
  normalizeJobRoutingGroups,
  readPlanAutomationMode,
} from '@testsaurus/shared';
import * as yaml from 'js-yaml';

/**
 * GitHub's `workflow_dispatch` inputs payload is capped at 65,535 characters
 * across every input. The largest committed job config measured
 * (`qa-driver-app---py` `job_configs/QALM-RDLP2E.yaml`, 62 jobs) is 13,080 bytes,
 * so the full YAML stays an inline input. 50,000 leaves room for the other inputs.
 */
const MAX_DISPATCH_YAML_CHARS = 50_000;
export const GITHUB_DISPATCH_INPUTS_MAX_CHARS = 65_535;

function parseEnvList(raw: unknown, label: string): JobPlanEnvEntry[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new BadRequestException(`${label} must be a list of single-key maps`);
  }
  const result: JobPlanEnvEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new BadRequestException(`Invalid ${label} entry: expected a single-key map`);
    }
    const entries = Object.entries(item as Record<string, unknown>);
    if (entries.length !== 1) {
      throw new BadRequestException(`Invalid ${label} entry: expected exactly one key per item`);
    }
    const [key, value] = entries[0];
    const trimmedKey = String(key).trim();
    if (!trimmedKey) {
      throw new BadRequestException(`${label} entries must not use empty keys`);
    }
    result.push({
      key: trimmedKey,
      value: value == null ? '' : String(value),
    });
  }
  return result;
}

function assertEnvKeyStructure(entries: JobPlanEnvEntry[], label: string): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) {
      throw new BadRequestException(`${label} has an empty key`);
    }
    if (seen.has(key)) {
      throw new BadRequestException(`${label} contains duplicate key ${key}`);
    }
    seen.add(key);
  }
}

function assertEnvValuesNonEmpty(
  entries: JobPlanEnvEntry[],
  label: string,
  options: { skipKeys?: ReadonlySet<string> } = {},
): void {
  const skipKeys = options.skipKeys ?? new Set<string>();
  for (const entry of entries) {
    const key = entry.key.trim();
    if (skipKeys.has(key)) continue;
    if (!entry.value.trim()) {
      throw new BadRequestException(`${label} ${key} needs a value`);
    }
  }
}

const OPTIONAL_PLAN_ENV_KEYS = new Set<string>([
  ...JOB_PLAN_OPTIONAL_PLAN_ENV_KEYS,
  // Older managed plans may contain this unused setting, including a blank value.
  'NV_QA_PRIORITY',
]);

function assertEnvEntries(
  entries: JobPlanEnvEntry[],
  label: string,
  options: { skipEmptyValueKeys?: ReadonlySet<string> } = {},
): void {
  assertEnvKeyStructure(entries, label);
  assertEnvValuesNonEmpty(entries, label, { skipKeys: options.skipEmptyValueKeys });
}

function assertPlanEnvEntries(entries: JobPlanEnvEntry[]): void {
  assertEnvEntries(entries, 'plan env', { skipEmptyValueKeys: OPTIONAL_PLAN_ENV_KEYS });
}

const DISPATCH_ONLY_JOB_ENV_KEYS = new Set([
  JOB_PLAN_TESTSAURUS_REFS_KEY,
  ...JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
]);

function branchEffectiveAutomationModes(branch: JobPlanBranch, planMode: JobPlanAutomationMode): string[] {
  const defaultMode = branch.automationMode ?? planMode;
  return [...new Set(branch.jobs.map((job) => {
    const override = job.env.find((entry) => entry.key === JOB_PLAN_AUTOMATION_MODE_KEY)?.value.trim();
    return override || defaultMode;
  }))];
}

function normalizeBranchAutomation(branch: JobPlanBranch, planMode: JobPlanAutomationMode): JobPlanBranch {
  const branchName = branch.branchName.trim() || 'unnamed';
  const effectiveModes = branchEffectiveAutomationModes(branch, planMode);
  if (effectiveModes.length > 1) {
    throw new BadRequestException(
      `Branch ${branchName} mixes automation modes (${effectiveModes.join(', ')}). Use one mode per branch.`,
    );
  }

  const mode = (effectiveModes[0] ?? branch.automationMode ?? planMode) as JobPlanAutomationMode;
  if (!isJobPlanAutomationMode(mode)) {
    throw new BadRequestException(`Branch ${branchName} has invalid automation mode ${mode}`);
  }

  return {
    branchName: branch.branchName,
    automationMode: mode,
    jobs: branch.jobs.map((job) => ({
      ...job,
      env: job.env.filter((entry) => entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY),
    })),
  };
}

/** Only editable plans migrate; frozen dispatch snapshots retain their saved settings. */
function migrateEditablePlanConcurrency(document: JobPlanDocument): JobPlanDocument {
  return {
    ...document,
    env: document.env.filter((entry) => entry.key !== 'NV_QA_PARALLEL'),
    branches: document.branches.map((branch) => ({
      ...branch,
      jobs: normalizeJobPlanConcurrency(document.env, branch.jobs).jobs,
    })),
  };
}

export function normalizeJobPlanAutomation(document: JobPlanDocument): JobPlanDocument {
  const planMode = readPlanAutomationMode(document.env);
  const branches = document.branches.map((branch) => normalizeBranchAutomation(branch, planMode));
  const env = document.env.filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY);
  const planModeIndex = env.findIndex((entry) => entry.key === JOB_PLAN_AUTOMATION_MODE_KEY);

  if (branches.length === 1) {
    const branchMode = branches[0].automationMode ?? planMode;
    if (planModeIndex >= 0) env[planModeIndex] = { key: JOB_PLAN_AUTOMATION_MODE_KEY, value: branchMode };
    else env.push({ key: JOB_PLAN_AUTOMATION_MODE_KEY, value: branchMode });
    return {
      ...document,
      env,
      branches: branches.map((branch) => ({ ...branch, automationMode: branchMode })),
    };
  }

  if (planModeIndex < 0) {
    env.push({ key: JOB_PLAN_AUTOMATION_MODE_KEY, value: planMode });
  }

  return { ...document, env, branches };
}

function jobEnvForYaml(
  job: JobPlanJob,
  branchMode: JobPlanAutomationMode,
  planMode: JobPlanAutomationMode,
  options: { includeDispatchRefs?: boolean } = {},
): JobPlanEnvEntry[] {
  const env = job.env.filter((entry) =>
    entry.key !== JOB_PLAN_AUTOMATION_MODE_KEY &&
    (options.includeDispatchRefs || entry.key !== JOB_PLAN_TESTSAURUS_REFS_KEY),
  );
  if (branchMode !== planMode) {
    return [...env, { key: JOB_PLAN_AUTOMATION_MODE_KEY, value: branchMode }];
  }
  return env;
}

function buildBranchPayload(document: JobPlanDocument, options: { includeDispatchRefs?: boolean } = {}) {
  const normalized = normalizeJobPlanAutomation(document);
  const planMode = readPlanAutomationMode(normalized.env);
  return normalized.branches.map((branch) => {
    const branchMode = branch.automationMode ?? planMode;
    return {
      branch_name: branch.branchName,
      job_configs: branch.jobs.map((job) => {
        const queue = job.queue?.trim();
        return {
          name: job.name,
          phase: job.phase.trim() || 'P2',
          ...(queue ? { queue } : {}),
          env: jobEnvForYaml(job, branchMode, planMode, options).map((entry) => ({ [entry.key]: entry.value })),
        };
      }),
    };
  });
}

function buildJobPlanYaml(key: string, document: JobPlanDocument, options: { includeDispatchRefs?: boolean } = {}): string {
  const env = document.env.filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY);
  const payload = {
    id: formatId(document.id.trim()),
    name: key.trim(),
    env: [
      { [JOB_PLAN_TESTSAURUS_PLAN_KEY]: '1' },
      ...env.map((entry) => ({ [entry.key]: entry.value })),
    ],
    branches: buildBranchPayload(document, options),
  };
  return yaml.dump(payload, {
    lineWidth: 120,
    noRefs: true,
    quotingType: '"',
    forceQuotes: false,
  }).trimEnd();
}

function parseTagIds(raw: unknown): number[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    throw new BadRequestException('Job tagIds must be an array of project tag ids');
  }
  const tagIds: number[] = [];
  for (const value of raw) {
    const tagId = Number(value);
    if (!Number.isInteger(tagId) || tagId <= 0) {
      throw new BadRequestException('Job tagIds must contain positive integers');
    }
    if (tagIds.includes(tagId)) {
      throw new BadRequestException('Job tagIds must not contain duplicates');
    }
    tagIds.push(tagId);
  }
  return tagIds;
}

function parseRoutingGroups(raw: unknown, legacyTagIds: number[]): number[][] {
  if (Array.isArray(raw) && raw.length) {
    const groups: number[][] = [];
    for (const group of raw) {
      if (!Array.isArray(group)) {
        throw new BadRequestException('Job routingGroups must be an array of tag id arrays');
      }
      const tagIds = parseTagIds(group);
      if (tagIds.length) groups.push(tagIds);
    }
    if (groups.length) return groups;
  }
  if (legacyTagIds.length) return legacyTagIds.map((tagId) => [tagId]);
  return [];
}

function parseJob(raw: unknown, dispatch = false): JobPlanJob {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new BadRequestException('Each job_configs entry must be a map');
  }
  const job = raw as Record<string, unknown>;
  const name = String(job.name ?? '').trim();
  const phase = String(job.phase ?? '').trim() || 'P2';
  const queue = String(job.queue ?? '').trim();
  if (!name) throw new BadRequestException('Each job must have a name');
  const env = parseEnvList(job.env, `job ${name} env`).filter(
    (entry) => dispatch || entry.key !== JOB_PLAN_TESTSAURUS_REFS_KEY,
  );
  assertEnvKeyStructure(env, `job ${name} env`);
  const legacyTagIds = job.tagIds != null || job.tag_ids != null
    ? parseTagIds(job.tagIds ?? job.tag_ids)
    : [];
  const routingGroups = parseRoutingGroups(job.routingGroups ?? job.routing_groups, legacyTagIds);
  return queue
    ? { name, phase, queue, routingGroups, env }
    : { name, phase, routingGroups, env };
}

function parseBranches(raw: unknown, dispatch = false): JobPlanBranch[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BadRequestException('Job plan YAML must include at least one branch');
  }
  const branches = raw.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new BadRequestException('Each branch entry must be a map');
    }
    const branch = entry as Record<string, unknown>;
    const branchName = String(branch.branch_name ?? '').trim();
    if (!branchName) throw new BadRequestException('Each branch must have branch_name');
    const rawJobs = branch.job_configs;
    if (!Array.isArray(rawJobs) || rawJobs.length === 0) {
      throw new BadRequestException(`Branch ${branchName} must contain at least one job`);
    }
    const jobs = rawJobs.map((job) => parseJob(job, dispatch));
    const names = new Set<string>();
    for (const job of jobs) {
      if (names.has(job.name)) {
        throw new BadRequestException(`Duplicate job name ${job.name} in branch ${branchName}`);
      }
      names.add(job.name);
    }
    return { branchName, jobs };
  });
  const branchNames = new Set<string>();
  for (const branch of branches) {
    if (branchNames.has(branch.branchName)) {
      throw new BadRequestException(`Duplicate branch name ${branch.branchName}`);
    }
    branchNames.add(branch.branchName);
  }
  return branches;
}

function parseRootYaml(source: string): Record<string, unknown> {
  let data: unknown;
  try {
    data = yaml.load(source);
  } catch (error) {
    throw new BadRequestException(`Invalid YAML: ${(error as Error).message}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new BadRequestException('Job plan YAML must be a map');
  }
  return data as Record<string, unknown>;
}

function stripPlanMarker(env: JobPlanEnvEntry[]): JobPlanEnvEntry[] {
  return env.filter((entry) => entry.key !== JOB_PLAN_TESTSAURUS_PLAN_KEY);
}

function rejectLegacyTags(entries: JobPlanEnvEntry[], label: string): void {
  if (entries.some((entry) => entry.key === JOB_PLAN_LEGACY_TAGS_KEY)) {
    throw new BadRequestException(`${label} must not include ${JOB_PLAN_LEGACY_TAGS_KEY}`);
  }
}

function syncProjectId(env: JobPlanEnvEntry[], projectId: string): JobPlanEnvEntry[] {
  const index = env.findIndex((entry) => entry.key === 'NV_QA_PROJECT_ID');
  if (index >= 0) {
    const next = [...env];
    next[index] = { key: 'NV_QA_PROJECT_ID', value: projectId };
    return next;
  }
  return [...env, { key: 'NV_QA_PROJECT_ID', value: projectId }];
}

function parsePythonDocument(
  root: Record<string, unknown>,
  expectedKey?: string,
  options: { forImport?: boolean; dispatch?: boolean } = {},
): JobPlanDocument {
  if ('project_id' in root) {
    throw new BadRequestException('Job plan YAML must use id and name. project_id files are not supported');
  }
  const id = root.id;
  const name = String(root.name ?? '').trim();
  if (id == null || id === '') {
    throw new BadRequestException('Job plan YAML must include id');
  }
  if (!name) {
    throw new BadRequestException('Job plan YAML must include name');
  }
  const projectId = String(id).trim();
  const env = stripPlanMarker(syncProjectId(parseEnvList(root.env, 'plan env'), projectId));
  rejectLegacyTags(env, 'plan env');
  assertPlanEnvEntries(env);
  const rawDocument: JobPlanDocument = {
    dialect: 'python',
    id: projectId,
    name,
    env,
    branches: parseBranches(root.branches, options.dispatch),
  };
  const document = normalizeJobPlanAutomation(options.dispatch ? rawDocument : migrateEditablePlanConcurrency(rawDocument));
  validateJobPlanDocument(expectedKey ?? name, document, {
    requireJobTags: !options.forImport && !options.dispatch,
    allowLegacyJobTags: options.forImport === true,
  });
  return document;
}

/** Read a frozen dispatch snapshot without stripping its compiled job refs. */
export function parseJobPlanDispatchYaml(source: string, expectedKey?: string): JobPlanDocument {
  const document = parsePythonDocument(parseRootYaml(source), expectedKey, { dispatch: true });
  if (document.branches.some((branch) => branch.jobs.some((job) =>
    !job.env.find((entry) => entry.key === JOB_PLAN_TESTSAURUS_REFS_KEY)?.value.trim()))) {
    throw new BadRequestException('Saved dispatch plan is missing compiled job refs');
  }
  return document;
}

export function parseJobPlanYaml(source: string, expectedKey?: string): JobPlanDocument {
  return parsePythonDocument(parseRootYaml(source), expectedKey);
}

export function validateJobPlanDocument(
  key: string,
  document: JobPlanDocument,
  options: {
    checkSerializedSize?: boolean;
    projectTagIds?: ReadonlySet<number>;
    requireJobTags?: boolean;
    allowLegacyJobTags?: boolean;
  } = {},
): void {
  const requireJobTags = options.requireJobTags !== false;
  const allowLegacyJobTags = options.allowLegacyJobTags === true;
  document = normalizeJobPlanAutomation(document);
  const normalizedKey = key.trim();
  if (!normalizedKey) {
    throw new BadRequestException('Plan key is required');
  }
  if (!JOB_PLAN_KEY_PATTERN.test(normalizedKey)) {
    throw new BadRequestException('Plan key must be a safe filename stem such as QAFM-HDFE');
  }
  if (!document.id?.trim()) {
    throw new BadRequestException('Project id is required');
  }
  if (!document.name?.trim()) {
    throw new BadRequestException('Plan name is required');
  }
  if (document.name.trim() !== normalizedKey) {
    throw new BadRequestException('Plan name must match the plan key');
  }

  if (!document.branches.length) {
    throw new BadRequestException('Job plan must contain one branch');
  }
  if (document.branches.length !== 1) {
    throw new BadRequestException('Job plan must contain exactly one branch');
  }
  rejectLegacyTags(document.env, 'plan env');
  assertPlanEnvEntries(document.env);
  for (const entry of document.env) {
    if ((entry.key === 'MAX_PARALLEL' || entry.key === 'NV_QA_PARALLEL') && !isValidJobPlanParallelism(entry.value)) {
      throw new BadRequestException(`${entry.key} must be a positive integer`);
    }
  }
  const branchNames = new Set<string>();
  for (const branch of document.branches) {
    const branchName = branch.branchName.trim();
    if (!branchName) throw new BadRequestException('Each branch must have a branch name');
    if (branchNames.has(branchName)) {
      throw new BadRequestException(`Duplicate branch name ${branchName}`);
    }
    branchNames.add(branchName);
    if (!branch.jobs.length) {
      throw new BadRequestException(`Branch ${branchName} must contain at least one job`);
    }
    if (!branch.automationMode || !isJobPlanAutomationMode(branch.automationMode)) {
      throw new BadRequestException(`Branch ${branchName} needs an automation mode`);
    }
    const jobNames = new Set<string>();
    for (const job of branch.jobs) {
      if (!job.name.trim()) throw new BadRequestException(`Branch ${branchName} has a job without a name`);
      if (!job.phase.trim()) throw new BadRequestException(`Job ${job.name} is missing phase`);
      if (jobNames.has(job.name)) {
        throw new BadRequestException(`Duplicate job name ${job.name} in branch ${branchName}`);
      }
      jobNames.add(job.name);
      if (job.env.some((entry) => entry.key === JOB_PLAN_AUTOMATION_MODE_KEY)) {
        throw new BadRequestException(
          `Job ${job.name} must not set ${JOB_PLAN_AUTOMATION_MODE_KEY}; set the branch automation mode instead`,
        );
      }
      if (!allowLegacyJobTags && job.env.some((entry) => entry.key === JOB_PLAN_LEGACY_TAGS_KEY)) {
        throw new BadRequestException(
          `Job ${job.name} must not set ${JOB_PLAN_LEGACY_TAGS_KEY}; assign Testsaurus tags on the job instead`,
        );
      }
      const workers = job.env.find((entry) => entry.key === 'NV_QA_PARALLEL');
      if (workers && !isValidJobPlanParallelism(workers.value)) {
        throw new BadRequestException(`Job ${job.name}: NV_QA_PARALLEL must be a positive integer`);
      }
      assertEnvKeyStructure(job.env, `job ${job.name} env`);
      assertEnvValuesNonEmpty(job.env, `job ${job.name} env`, { skipKeys: DISPATCH_ONLY_JOB_ENV_KEYS });
      const routingGroups = normalizeJobRoutingGroups(job);
      if (requireJobTags && !jobHasRoutingGroups(routingGroups)) {
        throw new BadRequestException(`Job ${job.name} needs at least one routing group with tags`);
      }
      if (options.projectTagIds) {
        for (const tagId of flattenRoutingGroupTagIds(routingGroups)) {
          if (!options.projectTagIds.has(tagId)) {
            throw new BadRequestException(`Job ${job.name} references unknown tag #${tagId}`);
          }
        }
      }
    }
  }
  if (options.checkSerializedSize !== false) {
    const serialized = buildJobPlanYaml(normalizedKey, document);
    if (serialized.length > MAX_DISPATCH_YAML_CHARS) {
      throw new BadRequestException(
        `Serialized job plan exceeds ${MAX_DISPATCH_YAML_CHARS} characters (${serialized.length})`,
      );
    }
  }
}

function formatScalar(value: string): string {
  if (/^\d+$/.test(value)) return value;
  if (value === 'true' || value === 'false') return value;
  if (/^[A-Za-z0-9._/@()-]+$/.test(value) && !value.includes(' ')) return value;
  return JSON.stringify(value);
}

function formatId(value: string): string | number {
  return /^\d+$/.test(value) ? Number(value) : value;
}

export function serializeJobPlanYaml(key: string, document: JobPlanDocument): string {
  const normalized = normalizeJobPlanAutomation(migrateEditablePlanConcurrency(document));
  validateJobPlanDocument(key, normalized, { checkSerializedSize: false });
  const yamlText = buildJobPlanYaml(key, normalized);
  if (yamlText.length > MAX_DISPATCH_YAML_CHARS) {
    throw new BadRequestException(
      `Serialized job plan exceeds ${MAX_DISPATCH_YAML_CHARS} characters (${yamlText.length})`,
    );
  }
  return yamlText;
}

export function serializeJobPlanDispatchYaml(
  key: string,
  document: JobPlanDocument,
  options: { requireJobTags?: boolean } = {},
): string {
  const normalized = normalizeJobPlanAutomation(document);
  validateJobPlanDocument(key, normalized, {
    checkSerializedSize: false,
    projectTagIds: undefined,
    requireJobTags: options.requireJobTags,
  });
  const yamlText = buildJobPlanYaml(key, normalized, { includeDispatchRefs: true });
  if (yamlText.length > MAX_DISPATCH_YAML_CHARS) {
    throw new BadRequestException(
      `Serialized job plan exceeds ${MAX_DISPATCH_YAML_CHARS} characters (${yamlText.length})`,
    );
  }
  return yamlText;
}

export function importJobPlanYaml(source: string, key?: string): { key: string; document: JobPlanDocument } {
  const provisionalKey = key?.trim();
  const parsed = parsePythonDocument(parseRootYaml(source), provisionalKey, { forImport: true });
  const resolvedKey = provisionalKey ?? parsed.name!.trim();
  const synced = normalizeJobPlanAutomation({ ...parsed, name: resolvedKey, dialect: 'python' as const });
  validateJobPlanDocument(resolvedKey, synced, {
    requireJobTags: false,
    allowLegacyJobTags: true,
  });
  return { key: resolvedKey, document: synced };
}
