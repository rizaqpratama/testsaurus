'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { projectJobPlansApi } from '@/lib/api/project-job-plans';
import { tagsApi } from '@/lib/api/tags';
import RoutingGroupsEditor from '@/components/projects/RoutingGroupsEditor';
import { TAG_COLORS } from '@/lib/tag-colors';
import type {
  JobPlanAutomationMode,
  JobPlanBranch,
  JobPlanDocument,
  JobPlanEnvEntry,
  JobPlanJob,
  ProjectJobPlan,
  Tag,
} from '@/types';
import {
  JOB_PLAN_AUTOMATION_MODES,
  JOB_PLAN_PHASES,
  orderedPhasesFromJobs,
  JOB_PLAN_LEGACY_TAGS_KEY,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  applyAutomationModeToDocument,
  applyAutomationModeToJobEnv,
  applyAutomationModeToPlanEnv,
  buildPlanEnvForMode,
  finalizeJobEnvForSave,
  formatEffectiveRoutingSummary,
  jobHasRoutingGroups,
  normalizeJobRoutingGroups,
  JOB_PLAN_REQUIRED_JOB_ENV_KEYS,
  JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS,
  readPlanAutomationMode,
  sanitizeJobPlanDocument,
} from '@/types';

const INPUT_CLASS =
  'h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';

const SELECT_TRIGGER_CLASS =
  `${INPUT_CLASS} data-[size=default]:h-[44px] data-[size=sm]:h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 text-[var(--body-md)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-[var(--hairline)]/70 [&_svg]:size-4`;

const ENV_INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--surface-card)] px-2.5 py-1 font-mono text-[var(--code-size)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-2 focus-visible:ring-[var(--hairline)]/70';

const FIELD_ERROR_CLASS =
  'mt-1 rounded-[var(--rounded-sm)] bg-[var(--destructive)]/10 px-2 py-1 text-xs text-[var(--destructive)]';

const INLINE_ERROR_CLASS =
  'rounded-[var(--rounded-sm)] bg-[var(--destructive)]/10 px-2 py-1 text-sm text-[var(--destructive)]';

const FIELD_LABEL_CLASS = 'text-sm font-semibold text-[var(--ink)]';

const PROJECT_ID_KEY = 'NV_QA_PROJECT_ID';
const AUTOMATION_MODE_KEY = 'NV_QA_AUTOMATION_MODE';
const JOB_HIDDEN_ENV_KEYS = [AUTOMATION_MODE_KEY, JOB_PLAN_LEGACY_TAGS_KEY] as const;

const PLAN_MANAGED_KEYS = [PROJECT_ID_KEY, AUTOMATION_MODE_KEY, JOB_PLAN_TESTSAURUS_PLAN_KEY] as const;

function readEnv(entries: JobPlanEnvEntry[], key: string) {
  return entries.find((entry) => entry.key === key)?.value ?? '';
}

function writeEnv(entries: JobPlanEnvEntry[], key: string, value: string) {
  const index = entries.findIndex((entry) => entry.key === key);
  if (index >= 0) {
    const next = [...entries];
    next[index] = { key, value };
    return next;
  }
  return [...entries, { key, value }];
}

function removeEnv(entries: JobPlanEnvEntry[], key: string) {
  return entries.filter((entry) => entry.key !== key);
}

function visibleEnv(entries: JobPlanEnvEntry[], hiddenKeys: readonly string[]) {
  const hidden = new Set(hiddenKeys);
  return entries.filter((entry) => !hidden.has(entry.key));
}

function applyVisibleEnv(
  current: JobPlanEnvEntry[],
  nextVisible: JobPlanEnvEntry[],
  hiddenKeys: readonly string[],
) {
  const hidden = new Set(hiddenKeys);
  const cleaned = nextVisible.filter((entry) => !hidden.has(entry.key));
  const result: JobPlanEnvEntry[] = [];
  let cursor = 0;
  for (const entry of current) {
    if (hidden.has(entry.key)) {
      result.push(entry);
      continue;
    }
    if (cursor < cleaned.length) {
      result.push(cleaned[cursor]);
      cursor += 1;
    }
  }
  while (cursor < cleaned.length) {
    result.push(cleaned[cursor]);
    cursor += 1;
  }
  return result;
}

function jobVariablesEnvHint(mode: JobPlanAutomationMode): string {
  const base = 'Set NV_SYSTEM_ID (country) and NV_QA_TEST_DATA (tests/data/*.yaml). Both are required before save.';
  if (mode !== 'mobile') return base;
  return `${base} Mobile farm vars below are optional; set app ref when booking a device (e.g. nv-driver-app:latest).`;
}

function jobEnvIssues(entries: JobPlanEnvEntry[]): EnvIssue[] {
  const required = new Set<string>(JOB_PLAN_REQUIRED_JOB_ENV_KEYS);
  return entries.map((entry) => {
    const issue: EnvIssue = {};
    if (required.has(entry.key) && !entry.value.trim()) {
      issue.value = 'Value is required.';
    }
    return issue;
  });
}

function automationModeEnvHint(mode: JobPlanAutomationMode): string {
  switch (mode) {
    case 'api':
      return 'API plans use the shared QA defaults below. DB host and credentials come from GitHub Actions vars, not this plan.';
    case 'web':
      return 'Web plans use the shared QA defaults below.';
    case 'mobile':
      return 'Mobile plans prepopulate Maestro and app artifact vars. Set NV_QA_MOBILE_APP_URL before dispatch.';
  }
}

function defaultJobEnv(mode: JobPlanAutomationMode): JobPlanEnvEntry[] {
  return applyAutomationModeToJobEnv([], mode);
}

function newJob(phase: string, mode: JobPlanAutomationMode): JobPlanJob {
  return {
    name: 'New job',
    phase,
    routingGroups: [[]],
    env: defaultJobEnv(mode),
  };
}

function emptyDocument(projectIdValue: string, key = ''): JobPlanDocument {
  return {
    dialect: 'python',
    id: projectIdValue,
    name: key,
    env: buildPlanEnvForMode('api', projectIdValue),
    branches: [{
      branchName: 'master',
      automationMode: 'api',
      jobs: [newJob('P2', 'api')],
    }],
  };
}

function draftSnapshot(key: string, document: JobPlanDocument) {
  return JSON.stringify({ key, document });
}

type EnvIssue = { key?: string; value?: string };

function envIssues(entries: JobPlanEnvEntry[]): EnvIssue[] {
  const keys = entries.map((entry) => entry.key.trim());
  return entries.map((entry, index) => {
    const key = keys[index];
    const issue: EnvIssue = {};
    if (!key) issue.key = 'Key is required.';
    else if (keys.filter((candidate) => candidate === key).length > 1) issue.key = `${key} is already added.`;
    if (!entry.value.trim()) issue.value = 'Value is required.';
    return issue;
  });
}

function hasEnvIssues(issues: EnvIssue[]) {
  return issues.some((issue) => issue.key || issue.value);
}

function downloadYaml(filename: string, yaml: string) {
  const blob = new Blob([yaml], { type: 'application/yaml' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function EnvRows({
  entries,
  onChange,
  issues = [],
  optionalKeys = [],
  scrollThreshold = 5,
}: {
  entries: JobPlanEnvEntry[];
  onChange: (next: JobPlanEnvEntry[]) => void;
  issues?: EnvIssue[];
  optionalKeys?: readonly string[];
  scrollThreshold?: number;
}) {
  const scrollable = entries.length >= scrollThreshold;
  const optional = new Set(optionalKeys);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs text-[var(--muted-foreground)]">
        {entries.length} variable{entries.length === 1 ? '' : 's'}. Scroll when the list is long.
      </p>
      <div className={`overflow-x-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] ${scrollable ? 'max-h-72' : ''}`}>
        <div className={scrollable ? 'max-h-72 overflow-y-auto' : ''}>
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--surface-card)]">
              <tr className="border-b border-[var(--hairline)]">
                <th className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)]">Key</th>
                <th className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)]">Value</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, index) => {
                const issue = issues[index];
                const isOptional = optional.has(entry.key);
                return (
                  <tr key={entry.key} className="border-b border-[var(--hairline-soft)] align-top last:border-b-0">
                    <td className="px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2 px-2.5 py-1">
                        <span className="truncate font-mono text-[var(--code-size)] text-[var(--ink)]">
                          {entry.key}
                        </span>
                        {isOptional ? (
                          <span className="shrink-0 text-xs text-[var(--muted-foreground)]">optional</span>
                        ) : null}
                      </div>
                      {issue?.key && <p role="alert" className={FIELD_ERROR_CLASS}>{issue.key}</p>}
                    </td>
                    <td className="px-3 py-2">
                      <Input
                        value={entry.value}
                        onChange={(event) => {
                          const next = [...entries];
                          next[index] = { ...entry, value: event.target.value };
                          onChange(next);
                        }}
                        aria-label={entry.key ? `${entry.key} value` : 'Env value'}
                        aria-invalid={issue?.value ? true : undefined}
                        className={ENV_INPUT_CLASS}
                      />
                      {issue?.value && <p role="alert" className={FIELD_ERROR_CLASS}>{issue.value}</p>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function JobEditor({
  job,
  automationMode,
  onChange,
  onRemove,
  onMoveEarlier,
  onMoveLater,
  canMoveEarlier,
  canMoveLater,
  projectTags,
  onCreateTag,
  nameError,
  tagsError,
  envRowIssues = [],
}: {
  job: JobPlanJob;
  automationMode: JobPlanAutomationMode;
  onChange: (next: JobPlanJob) => void;
  onRemove: () => void;
  onMoveEarlier: () => void;
  onMoveLater: () => void;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  projectTags: Tag[];
  onCreateTag: (name: string) => Promise<Tag>;
  nameError?: string;
  tagsError?: string;
  envRowIssues?: EnvIssue[];
}) {
  const nameId = useId();
  const phaseId = useId();
  const mergedJobEnv = applyAutomationModeToJobEnv(job.env, automationMode);
  const visibleJobEnv = visibleEnv(mergedJobEnv, JOB_HIDDEN_ENV_KEYS);
  const tagNameById = Object.fromEntries(projectTags.map((tag) => [tag.id, tag.name]));
  const tagsPreview = formatEffectiveRoutingSummary(normalizeJobRoutingGroups(job), tagNameById);
  return (
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4">
      <div className="mb-3 flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={nameId} className={FIELD_LABEL_CLASS}>Job name</label>
            <Input
              id={nameId}
              value={job.name}
              onChange={(event) => onChange({ ...job, name: event.target.value })}
              aria-invalid={nameError ? true : undefined}
              className={INPUT_CLASS}
            />
            {nameError && <p role="alert" className={INLINE_ERROR_CLASS}>{nameError}</p>}
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={phaseId} className={FIELD_LABEL_CLASS}>Phase</label>
            <Select value={job.phase || 'P2'} onValueChange={(phase) => onChange({ ...job, phase })}>
              <SelectTrigger id={phaseId} className={SELECT_TRIGGER_CLASS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {JOB_PLAN_PHASES.map((phase) => (
                  <SelectItem key={phase} value={phase}>{phase}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mb-3 flex flex-col gap-1">
          <span className={FIELD_LABEL_CLASS}>Routing tags</span>
          <RoutingGroupsEditor
            routingGroups={job.routingGroups ?? normalizeJobRoutingGroups(job)}
            allTags={projectTags}
            onChange={(routingGroups) => onChange({ ...job, routingGroups })}
            onCreateTag={onCreateTag}
            error={tagsError}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!canMoveEarlier} onClick={onMoveEarlier}>
            Move earlier
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!canMoveLater} onClick={onMoveLater}>
            Move later
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Remove job ${job.name || 'unnamed job'}`}
            onClick={onRemove}
          >
            Remove job
          </Button>
        </div>
      </div>
      <details className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas)]" open={visibleJobEnv.length <= 3}>
        <summary className="cursor-pointer list-none px-3 py-2 text-sm font-semibold text-[var(--ink)] [&::-webkit-details-marker]:hidden">
          Job variables ({visibleJobEnv.length})
          <span className="mt-0.5 block truncate font-normal text-xs text-[var(--muted-foreground)]">{tagsPreview}</span>
        </summary>
        <div className="border-t border-[var(--hairline-soft)] p-3">
          <p className="mb-3 text-xs text-[var(--muted-foreground)]">
            {jobVariablesEnvHint(automationMode)}
          </p>
          <EnvRows
            entries={visibleJobEnv}
            onChange={(env) => onChange({
              ...job,
              env: applyVisibleEnv(mergedJobEnv, env, JOB_HIDDEN_ENV_KEYS),
            })}
            issues={envRowIssues}
            optionalKeys={automationMode === 'mobile' ? JOB_PLAN_MOBILE_FARM_JOB_ENV_KEYS : []}
            scrollThreshold={4}
          />
        </div>
      </details>
    </div>
  );
}

function orderedPhases(branch: JobPlanBranch): string[] {
  return orderedPhasesFromJobs(branch.jobs);
}

function swapPhase(branch: JobPlanBranch, phase: string, direction: -1 | 1): JobPlanBranch {
  const phases = orderedPhases(branch);
  const neighbor = phases[phases.indexOf(phase) + direction];
  if (!neighbor) return branch;
  return {
    ...branch,
    jobs: branch.jobs.map((job) => {
      const current = job.phase || 'P2';
      if (current === phase) return { ...job, phase: neighbor };
      if (current === neighbor) return { ...job, phase };
      return job;
    }),
  };
}

function moveJob(branch: JobPlanBranch, job: JobPlanJob, direction: -1 | 1): JobPlanBranch {
  const phase = job.phase || 'P2';
  const indexes = branch.jobs
    .map((candidate, index) => ((candidate.phase || 'P2') === phase ? index : -1))
    .filter((index) => index >= 0);
  const current = branch.jobs.indexOf(job);
  const position = indexes.indexOf(current);
  const swapWith = indexes[position + direction];
  if (swapWith == null || position < 0) return branch;
  const jobs = [...branch.jobs];
  [jobs[current], jobs[swapWith]] = [jobs[swapWith], jobs[current]];
  return { ...branch, jobs };
}

function BranchEditor({
  branch,
  automationMode,
  onChange,
  projectTags,
  onCreateTag,
  nameError,
  jobIssues = [],
}: {
  branch: JobPlanBranch;
  automationMode: JobPlanAutomationMode;
  onChange: (next: JobPlanBranch) => void;
  projectTags: Tag[];
  onCreateTag: (name: string) => Promise<Tag>;
  nameError?: string;
  jobIssues?: { name?: string; tags?: string; env: EnvIssue[] }[];
}) {
  const branchId = useId();
  const phases = useMemo(() => orderedPhases(branch), [branch]);

  const addJob = (phase: string) => onChange({
    ...branch,
    jobs: [...branch.jobs, newJob(phase, automationMode)],
  });

  return (
    <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
      <div className="flex min-w-0 flex-col gap-2">
        <label htmlFor={branchId} className={FIELD_LABEL_CLASS}>Git branch</label>
        <Input
          id={branchId}
          value={branch.branchName}
          onChange={(event) => onChange({ ...branch, branchName: event.target.value })}
          aria-invalid={nameError ? true : undefined}
          className={INPUT_CLASS}
        />
        {nameError && <p role="alert" className={INLINE_ERROR_CLASS}>{nameError}</p>}
      </div>

      {phases.map((phase) => (
        <div key={phase} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Phase {phase}</h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phases[0] === phase}
                onClick={() => onChange(swapPhase(branch, phase, -1))}
              >
                Move phase earlier
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={phases[phases.length - 1] === phase}
                onClick={() => onChange(swapPhase(branch, phase, 1))}
              >
                Move phase later
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => addJob(phase)}>
                Add job
              </Button>
            </div>
          </div>
          {branch.jobs.filter((job) => (job.phase || 'P2') === phase).map((job) => {
            const jobIndex = branch.jobs.indexOf(job);
            const phaseIndexes = branch.jobs
              .map((candidate, index) => ((candidate.phase || 'P2') === phase ? index : -1))
              .filter((index) => index >= 0);
            const phasePosition = phaseIndexes.indexOf(jobIndex);
            return (
              <JobEditor
                key={`${phase}-${job.name}-${jobIndex}`}
                job={job}
                automationMode={automationMode}
                projectTags={projectTags}
                onCreateTag={onCreateTag}
                nameError={jobIssues[jobIndex]?.name}
                tagsError={jobIssues[jobIndex]?.tags}
                envRowIssues={jobIssues[jobIndex]?.env}
                canMoveEarlier={phasePosition > 0}
                canMoveLater={phasePosition >= 0 && phasePosition < phaseIndexes.length - 1}
                onMoveEarlier={() => onChange(moveJob(branch, job, -1))}
                onMoveLater={() => onChange(moveJob(branch, job, 1))}
                onChange={(next) => onChange({
                  ...branch,
                  jobs: branch.jobs.map((candidate) => (candidate === job ? next : candidate)),
                })}
                onRemove={() => onChange({
                  ...branch,
                  jobs: branch.jobs.filter((candidate) => candidate !== job),
                })}
              />
            );
          })}
        </div>
      ))}

      {phases.length === 0 && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => addJob('P2')}>
          Add job
        </Button>
      )}
    </section>
  );
}

type FieldErrors = { key?: string };

function documentProblems(document: JobPlanDocument): string | null {
  const branch = document.branches[0];
  if (!branch) return 'The plan needs a git branch name.';
  if (!branch.branchName.trim()) return 'Git branch name is required.';
  if (!branch.jobs.length) return 'Add at least one job.';
  for (const job of branch.jobs) {
      if (!jobHasRoutingGroups(normalizeJobRoutingGroups(job))) {
        return `Job ${job.name || 'unnamed'} needs at least one routing group with tags.`;
      }
    }
  return null;
}
type PendingLeave =
  | { kind: 'select'; plan: ProjectJobPlan }
  | { kind: 'create' }
  | { kind: 'import' };

export default function ProjectJobPlansSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [projectTags, setProjectTags] = useState<Tag[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [checkFields, setCheckFields] = useState(false);
  const [plans, setPlans] = useState<ProjectJobPlan[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const [draftKey, setDraftKey] = useState('');
  const [draftDocument, setDraftDocument] = useState<JobPlanDocument | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importYaml, setImportYaml] = useState('');
  const [importKey, setImportKey] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  const baselineRef = useRef('');
  const planCodeRef = useRef<HTMLInputElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);
  const automationModeId = useId();

  const selectedPlan = plans.find((plan) => plan.id === selectedId) ?? null;
  const dirty = draftDocument != null && draftSnapshot(draftKey, draftDocument) !== baselineRef.current;
  const draftPlanAutomationMode = draftDocument
    ? readPlanAutomationMode(draftDocument.env)
    : 'api';
  const mergedDraftPlanEnv = useMemo(() => {
    if (!draftDocument) return [];
    return applyAutomationModeToPlanEnv(
      draftDocument.env,
      draftPlanAutomationMode,
      { projectId: String(projectId) },
    );
  }, [draftDocument, draftPlanAutomationMode, projectId]);
  const visibleDraftPlanEnv = visibleEnv(mergedDraftPlanEnv, PLAN_MANAGED_KEYS);

  const handleCreateTag = async (name: string) => {
    const color = TAG_COLORS[projectTags.length % TAG_COLORS.length];
    const response = await tagsApi.create(projectId, { name, color });
    setProjectTags((current) => [...current, response.data]);
    return response.data;
  };

  const reportError = (message: string) => {
    setSuccess(null);
    setError(message);
    requestAnimationFrame(() => {
      errorBannerRef.current?.scrollIntoView({ block: 'nearest' });
    });
  };

  const reportSuccess = (message: string) => {
    setError(null);
    setSuccess(message);
  };

  const rememberBaseline = (key: string, document: JobPlanDocument) => {
    baselineRef.current = draftSnapshot(key, document);
  };

  const applyPlanDraft = (plan: ProjectJobPlan) => {
    const sanitized = sanitizeJobPlanDocument(JSON.parse(JSON.stringify(plan.document)) as JobPlanDocument);
    const document = applyAutomationModeToDocument(
      sanitized,
      readPlanAutomationMode(sanitized.env),
    );
    setDraftKey(plan.key);
    setDraftDocument(document);
    rememberBaseline(plan.key, document);
    setFieldErrors({});
    setCheckFields(false);
  };

  const handleAutomationModeChange = (mode: JobPlanAutomationMode) => {
    setDraftDocument((current) => (current ? applyAutomationModeToDocument(current, mode) : current));
  };

  const buildDocumentForSave = (key: string, document: JobPlanDocument): JobPlanDocument => {
    const testsaurusProjectId = String(projectId);
    const sanitized = sanitizeJobPlanDocument(document);
    const branch = sanitized.branches[0];
    const branchMode = readPlanAutomationMode(sanitized.env);
    const jobs = branch.jobs.map((job) => ({
      ...job,
      routingGroups: normalizeJobRoutingGroups(job),
      env: removeEnv(
        removeEnv(finalizeJobEnvForSave(job.env, branchMode), AUTOMATION_MODE_KEY),
        JOB_PLAN_LEGACY_TAGS_KEY,
      ),
    }));
    return {
      ...sanitized,
      dialect: 'python',
      id: testsaurusProjectId,
      name: key,
      env: applyAutomationModeToPlanEnv(
        writeEnv(
          writeEnv(sanitized.env, PROJECT_ID_KEY, testsaurusProjectId),
          AUTOMATION_MODE_KEY,
          branchMode,
        ),
        branchMode,
        { projectId: testsaurusProjectId },
      ),
      branches: [{
        ...branch,
        automationMode: branchMode,
        jobs,
      }],
    };
  };

  const loadPlans = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await projectJobPlansApi.list(projectId);
      setPlans(response.data);
      if (response.data.length && selectedId == null && !isNewDraft) {
        setSelectedId(response.data[0].id);
        applyPlanDraft(response.data[0]);
      }
    } catch (caught) {
      reportError(caught instanceof Error ? caught.message : 'Failed to load job plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    tagsApi.listByProject(projectId).then((response) => {
      if (!cancelled) setProjectTags(response.data);
    }).catch(() => {
      if (!cancelled) setProjectTags([]);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => {
    loadPlans().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const startCreate = () => {
    const document = emptyDocument(String(projectId));
    setSelectedId(null);
    setIsNewDraft(true);
    setDraftKey('');
    setDraftDocument(document);
    rememberBaseline('', document);
    setFieldErrors({});
    setCheckFields(false);
    setError(null);
    setSuccess(null);
  };

  const selectPlan = (plan: ProjectJobPlan) => {
    setIsNewDraft(false);
    setSelectedId(plan.id);
    applyPlanDraft(plan);
    setError(null);
    setSuccess(null);
  };

  const openImport = () => {
    setImportYaml('');
    setImportKey('');
    setImportError(null);
    setError(null);
    setSuccess(null);
    setImportOpen(true);
  };

  const requestLeave = (next: PendingLeave) => {
    if (dirty) {
      setPendingLeave(next);
      return;
    }
    if (next.kind === 'create') startCreate();
    else if (next.kind === 'select') selectPlan(next.plan);
    else openImport();
  };

  const confirmLeave = () => {
    const next = pendingLeave;
    setPendingLeave(null);
    if (!next) return;
    if (next.kind === 'create') startCreate();
    else if (next.kind === 'select') selectPlan(next.plan);
    else openImport();
  };

  const handleSave = async () => {
    if (!draftDocument) return;
    const key = isNewDraft ? draftKey.trim() : (selectedPlan?.key ?? draftKey.trim());
    const document = buildDocumentForSave(key, draftDocument);
    const nextFieldErrors: FieldErrors = {
      ...(isNewDraft && !key ? { key: 'Plan code is required.' } : {}),
    };
    if (nextFieldErrors.key) {
      setFieldErrors(nextFieldErrors);
      setSuccess(null);
      planCodeRef.current?.focus();
      planCodeRef.current?.scrollIntoView({ block: 'center' });
      return;
    }
    const planError = documentProblems(document);
    if (planError) {
      setCheckFields(true);
      reportError(planError);
      return;
    }
    if (!document.branches[0]) {
      reportError('Git branch name is required.');
      return;
    }
    const branch = document.branches[0];
    const automationMode = readPlanAutomationMode(document.env);
    const planEnvInvalid = hasEnvIssues(envIssues(visibleEnv(document.env, PLAN_MANAGED_KEYS)));
    const branchInvalid =
      !branch.branchName.trim()
      || !automationMode
      || branch.jobs.some((job) => !job.name.trim() || hasEnvIssues(jobEnvIssues(
        visibleEnv(applyAutomationModeToJobEnv(job.env, automationMode), JOB_HIDDEN_ENV_KEYS),
      )));
    if (planEnvInvalid || branchInvalid) {
      setCheckFields(true);
      setSuccess(null);
      requestAnimationFrame(() => {
        window.document.querySelector('[data-plan-editor] [aria-invalid="true"]')?.scrollIntoView({ block: 'center' });
      });
      return;
    }

    setSaving(true);
    setCheckFields(false);
    setFieldErrors({});
    setError(null);
    setSuccess(null);
    try {
      if (isNewDraft) {
        const response = await projectJobPlansApi.create(projectId, { key, document });
        setIsNewDraft(false);
        await loadPlans();
        setSelectedId(response.data.id);
        applyPlanDraft(response.data);
        reportSuccess(`Created job plan ${response.data.key}.`);
        return;
      }

      if (!selectedPlan) return;
      const response = await projectJobPlansApi.update(projectId, selectedPlan.id, {
        key: selectedPlan.key,
        document,
      });
      await loadPlans();
      setSelectedId(response.data.id);
      applyPlanDraft(response.data);
      reportSuccess(`Saved job plan ${response.data.key}.`);
    } catch (caught) {
      reportError(caught instanceof Error ? caught.message : 'Failed to save job plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async () => {
    if (!importYaml.trim()) return;
    setSaving(true);
    setImportError(null);
    setError(null);
    setSuccess(null);
    try {
      const response = await projectJobPlansApi.import(projectId, {
        yaml: importYaml,
        key: importKey.trim() || undefined,
      });
      await loadPlans();
      setIsNewDraft(false);
      setSelectedId(response.data.id);
      applyPlanDraft(response.data);
      setImportOpen(false);
      setImportYaml('');
      reportSuccess('Imported job plan.');
    } catch (caught) {
      setImportError(caught instanceof Error ? caught.message : 'Failed to import job plan.');
    } finally {
      setSaving(false);
    }
  };

  const loadSelectedYaml = async () => {
    if (!selectedPlan) return null;
    return projectJobPlansApi.exportYaml(projectId, selectedPlan.id);
  };

  const handleDownload = async () => {
    if (!selectedPlan) return;
    try {
      const yaml = await loadSelectedYaml();
      if (yaml == null) return;
      const filename = `${selectedPlan.key}.yaml`;
      downloadYaml(filename, yaml);
      reportSuccess(`Downloaded ${filename}.`);
    } catch (caught) {
      reportError(caught instanceof Error ? caught.message : 'Failed to download job plan.');
    }
  };

  const handleCopy = async () => {
    if (!selectedPlan) return;
    try {
      const yaml = await loadSelectedYaml();
      if (yaml == null) return;
      await navigator.clipboard.writeText(yaml);
      reportSuccess(`Copied ${selectedPlan.key}.yaml to the clipboard.`);
    } catch {
      reportError('Could not copy. Download the file instead.');
    }
  };

  const handleDelete = async () => {
    if (deleteTarget == null) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await projectJobPlansApi.remove(projectId, deleteTarget);
      setDeleteTarget(null);
      if (selectedId === deleteTarget) {
        setSelectedId(null);
        setDraftDocument(null);
        baselineRef.current = '';
      }
      await loadPlans();
      reportSuccess('Deleted job plan.');
    } catch (caught) {
      reportError(caught instanceof Error ? caught.message : 'Failed to delete job plan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">Job plans</h1>
          <p className="mt-1 max-w-3xl text-sm text-[var(--muted-foreground)]">
            A job plan is the YAML the runner reads. Pick Testsaurus tags on each job for routing; test run case selection defines build scope. GitHub secrets stay in the workflow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => requestLeave({ kind: 'import' })} disabled={saving}>Import YAML</Button>
          <Button type="button" onClick={() => requestLeave({ kind: 'create' })} disabled={saving}>New plan</Button>
        </div>
      </div>

      {error && (
        <div ref={errorBannerRef} role="alert" className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)]">
          {error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 text-sm text-[var(--ink)]">
          {success}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[var(--muted-foreground)]">Loading job plans…</p>
      ) : (
        <div className="flex flex-col gap-6">
          {(plans.length > 0 || isNewDraft) && (
            <div className="flex flex-wrap gap-2">
              {plans.map((plan) => (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => requestLeave({ kind: 'select', plan })}
                  className={`rounded-[var(--rounded-md)] border px-3 py-2 text-left text-sm transition-colors ${
                    selectedId === plan.id && !isNewDraft
                      ? 'border-[var(--hairline)] bg-[var(--surface-strong)] text-[var(--ink)]'
                      : 'border-transparent text-[var(--body)] hover:border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)]'
                  }`}
                >
                  <span className="font-semibold">{plan.key}</span>
                  <span className="ml-2 text-[var(--muted-foreground)]">Project id {plan.document.id || '—'}</span>
                </button>
              ))}
              {isNewDraft && (
                <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-strong)] px-3 py-2 text-sm text-[var(--ink)]">
                  <span className="font-semibold">New plan</span>
                  <span className="ml-2 text-[var(--muted-foreground)]">Draft</span>
                </div>
              )}
            </div>
          )}

          {draftDocument ? (
            <div className="flex flex-col gap-6" data-plan-editor>
              <section className="grid gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label htmlFor="job-plan-code" className="text-sm font-semibold text-[var(--ink)]">Plan code</label>
                  {isNewDraft ? (
                    <Input
                      id="job-plan-code"
                      ref={planCodeRef}
                      value={draftKey}
                      onChange={(event) => {
                        const nextKey = event.target.value;
                        setDraftKey(nextKey);
                        setDraftDocument((current) => (
                          current ? { ...current, name: nextKey } : current
                        ));
                        setFieldErrors((current) => ({ ...current, key: undefined }));
                      }}
                      aria-invalid={fieldErrors.key ? true : undefined}
                      aria-describedby={fieldErrors.key ? 'job-plan-code-error job-plan-code-hint' : 'job-plan-code-hint'}
                      className={INPUT_CLASS}
                    />
                  ) : (
                    <p
                      id="job-plan-code"
                      className="flex h-[44px] items-center rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 text-[var(--body-md)] text-[var(--ink)]"
                    >
                      {draftKey}
                    </p>
                  )}
                  <p id="job-plan-code-hint" className="text-xs text-[var(--muted-foreground)]">
                    {isNewDraft
                      ? 'Filename stem, for example QAFM-HDFE.'
                      : 'Plan code is the filename and stays fixed after create.'}
                  </p>
                  {fieldErrors.key && (
                    <p id="job-plan-code-error" role="alert" className={INLINE_ERROR_CLASS}>
                      {fieldErrors.key}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <p id="job-plan-project-id-label" className="text-sm font-semibold text-[var(--ink)]">Project id</p>
                  <p
                    id="job-plan-project-id"
                    aria-labelledby="job-plan-project-id-label"
                    className="flex h-[44px] items-center rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 text-[var(--body-md)] text-[var(--ink)]"
                  >
                    {projectId}
                  </p>
                  <p id="job-plan-project-id-hint" className="text-xs text-[var(--muted-foreground)]">
                    Testsaurus project id. This is also written as NV_QA_PROJECT_ID.
                  </p>
                </div>
              </section>

              <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
                <h2 className="mb-1 text-sm font-semibold text-[var(--ink)]">Plan env</h2>
                <p className="mb-3 text-xs text-[var(--muted-foreground)]">
                  Shared defaults for every job. Automation mode is written as NV_QA_AUTOMATION_MODE on save.
                </p>
                <div className="mb-3 grid gap-3 sm:grid-cols-3">
                  <div className="flex min-w-0 flex-col gap-1 sm:max-w-xs">
                    <label htmlFor={automationModeId} className={FIELD_LABEL_CLASS}>Automation mode</label>
                    <Select
                      value={readPlanAutomationMode(draftDocument.env)}
                      onValueChange={(value) => handleAutomationModeChange(value as JobPlanAutomationMode)}
                    >
                      <SelectTrigger id={automationModeId} className={SELECT_TRIGGER_CLASS}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {JOB_PLAN_AUTOMATION_MODES.map((mode) => (
                          <SelectItem key={mode} value={mode}>{mode}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <p className="mb-3 text-xs text-[var(--muted-foreground)]">
                  {automationModeEnvHint(readPlanAutomationMode(draftDocument.env))}
                </p>
                <EnvRows
                  entries={visibleDraftPlanEnv}
                  onChange={(env) => setDraftDocument({
                    ...draftDocument,
                    env: applyVisibleEnv(mergedDraftPlanEnv, env, PLAN_MANAGED_KEYS),
                  })}
                  issues={checkFields ? envIssues(visibleDraftPlanEnv) : []}
                  scrollThreshold={4}
                />
              </section>

              <p className="text-xs text-[var(--muted-foreground)]">
                Configure routing groups on each job. Every tag in a group must match; alternate groups are combined with OR. Test run case selection defines build scope; dispatch compiles matching refs per job.
              </p>

              {draftDocument.branches[0] && (
                <BranchEditor
                  branch={draftDocument.branches[0]}
                  automationMode={readPlanAutomationMode(draftDocument.env)}
                  projectTags={projectTags}
                  onCreateTag={handleCreateTag}
                  nameError={checkFields && !draftDocument.branches[0].branchName.trim()
                    ? 'Git branch name is required.'
                    : undefined}
                  jobIssues={checkFields ? draftDocument.branches[0].jobs.map((job) => ({
                    name: job.name.trim() ? undefined : 'Job name is required.',
                    tags: jobHasRoutingGroups(normalizeJobRoutingGroups(job))
                      ? undefined
                      : 'Add at least one tag to a routing group.',
                    env: jobEnvIssues(visibleEnv(
                      applyAutomationModeToJobEnv(job.env, readPlanAutomationMode(draftDocument.env)),
                      JOB_HIDDEN_ENV_KEYS,
                    )),
                  })) : []}
                  onChange={(next) => setDraftDocument({
                    ...draftDocument,
                    branches: [next],
                  })}
                />
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={handleSave} disabled={saving}>
                  {isNewDraft ? 'Create plan' : 'Save plan'}
                </Button>
                <Button type="button" variant="outline" onClick={handleDownload} disabled={!selectedPlan || isNewDraft || saving}>
                  Download YAML
                </Button>
                <Button type="button" variant="outline" onClick={handleCopy} disabled={!selectedPlan || isNewDraft || saving}>
                  Copy YAML
                </Button>
                {selectedPlan && !isNewDraft && (
                  <Button type="button" variant="outline" onClick={() => setDeleteTarget(selectedPlan.id)}>
                    Delete plan
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-[var(--muted-foreground)]">Select or create a job plan to edit it.</p>
          )}
        </div>
      )}

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (open || saving) return;
          setImportOpen(false);
          setImportError(null);
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Import job plan YAML</DialogTitle>
            <DialogDescription>
              Paste a job plan with id and name. Legacy NV_QA_TAGS rows are ignored on import — pick routing tags in the editor, then save.
            </DialogDescription>
          </DialogHeader>
          {importError && (
            <div role="alert" className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)]">
              {importError}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <label htmlFor="job-plan-import-key" className="text-sm font-semibold text-[var(--ink)]">Plan code override</label>
            <Input
              id="job-plan-import-key"
              value={importKey}
              onChange={(event) => setImportKey(event.target.value)}
              aria-describedby="job-plan-import-key-hint"
              className={INPUT_CLASS}
            />
            <p id="job-plan-import-key-hint" className="text-xs text-[var(--muted-foreground)]">
              Optional. Leave blank to use the name in the YAML.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="job-plan-import-yaml" className="text-sm font-semibold text-[var(--ink)]">YAML</label>
            <textarea
              id="job-plan-import-yaml"
              value={importYaml}
              onChange={(event) => setImportYaml(event.target.value)}
              rows={16}
              className="min-h-[320px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 font-mono text-[var(--code-size)] text-[var(--ink)] outline-none focus-visible:border-[var(--hairline-strong)]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => { setImportOpen(false); setImportError(null); }} disabled={saving}>Cancel</Button>
            <Button type="button" onClick={handleImport} disabled={saving || !importYaml.trim()}>Import</Button>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget != null}
        title="Delete job plan?"
        description="Automated runs that reference this plan will keep their execution snapshots, but future dispatches cannot select it."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <ConfirmDialog
        open={pendingLeave != null}
        title={pendingLeave?.kind === 'import' ? 'Replace unsaved changes?' : 'Discard unsaved changes?'}
        description={
          pendingLeave?.kind === 'import'
            ? 'Importing a YAML file replaces the plan you are editing.'
            : 'This plan has edits that are not saved.'
        }
        confirmLabel={pendingLeave?.kind === 'import' ? 'Continue' : 'Discard'}
        confirmVariant="destructive"
        onConfirm={confirmLeave}
        onCancel={() => setPendingLeave(null)}
      />
    </div>
  );
}
