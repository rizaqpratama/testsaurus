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
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import { projectJobPlansApi } from '@/lib/api/project-job-plans';
import { tagsApi } from '@/lib/api/tags';
import TagSelector from '@/components/ui/TagSelector';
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
  JOB_PLAN_JOB_ENV_SUGGESTIONS,
  JOB_PLAN_PHASES,
  orderedPhasesFromJobs,
  JOB_PLAN_PLAN_ENV_SUGGESTIONS,
  JOB_PLAN_LEGACY_TAGS_KEY,
  JOB_PLAN_TESTSAURUS_PLAN_KEY,
  sanitizeJobPlanDocument,
} from '@/types';

const INPUT_CLASS =
  'h-[44px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';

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
const PLAN_ENV_SUGGESTIONS = JOB_PLAN_PLAN_ENV_SUGGESTIONS.filter(
  (key) => key !== PROJECT_ID_KEY && key !== AUTOMATION_MODE_KEY,
);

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

function defaultJobEnv(): JobPlanEnvEntry[] {
  return [
    { key: 'NV_SYSTEM_ID', value: 'sg' },
  ];
}

function newJob(phase: string): JobPlanJob {
  return {
    name: 'New job',
    phase,
    tagIds: [],
    env: defaultJobEnv(),
  };
}

function emptyDocument(projectIdValue: string, key = ''): JobPlanDocument {
  return {
    dialect: 'python',
    id: projectIdValue,
    name: key,
    env: [
      { key: 'NV_QA_BUILD_NAME', value: 'qa' },
      { key: PROJECT_ID_KEY, value: projectIdValue },
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_PRIORITY', value: 'P0 or P1' },
      { key: AUTOMATION_MODE_KEY, value: 'api' },
    ],
    branches: [{
      branchName: 'master',
      automationMode: 'api',
      jobs: [newJob('P2')],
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

function envEntriesToLines(entries: JobPlanEnvEntry[]): string {
  return entries.map((entry) => `${entry.key}: ${entry.value}`).join('\n');
}

function parseEnvLines(source: string): { entries: JobPlanEnvEntry[]; error: string | null } {
  const entries: JobPlanEnvEntry[] = [];
  const lines = source.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) {
      return { entries: [], error: `Line ${index + 1} must use KEY: value format.` };
    }
    entries.push({
      key: trimmed.slice(0, colon).trim(),
      value: trimmed.slice(colon + 1).trim(),
    });
  }
  return { entries, error: null };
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

function EnvKeyField({
  value,
  suggestions,
  invalid,
  onChange,
}: {
  value: string;
  suggestions: readonly string[];
  invalid?: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const query = value.trim().toLowerCase();
  const filtered = suggestions.filter((key) => key.toLowerCase().includes(query));

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <Input
        value={value}
        title={value}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        aria-label={value ? `${value} key` : 'Env key'}
        aria-invalid={invalid || undefined}
        aria-expanded={open}
        aria-autocomplete="list"
        className={ENV_INPUT_CLASS}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-50 mt-1 max-h-48 w-max min-w-full overflow-y-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] shadow-md">
          {filtered.map((key) => (
            <button
              key={key}
              type="button"
              className="block w-full whitespace-nowrap px-3 py-2 text-left text-sm text-[var(--ink)] hover:bg-[var(--canvas-soft)]"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(key);
                setOpen(false);
              }}
            >
              {key}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function EnvRows({
  entries,
  onChange,
  suggestions,
  issues = [],
  allowBulkEdit = false,
  scrollThreshold = 5,
}: {
  entries: JobPlanEnvEntry[];
  onChange: (next: JobPlanEnvEntry[]) => void;
  suggestions: readonly string[];
  issues?: EnvIssue[];
  allowBulkEdit?: boolean;
  scrollThreshold?: number;
}) {
  const [editMode, setEditMode] = useState<'table' | 'bulk'>('table');
  const [bulkText, setBulkText] = useState(() => envEntriesToLines(entries));
  const [bulkError, setBulkError] = useState<string | null>(null);

  useEffect(() => {
    if (editMode === 'table') {
      setBulkText(envEntriesToLines(entries));
    }
  }, [entries, editMode]);

  const applyBulkText = () => {
    const parsed = parseEnvLines(bulkText);
    if (parsed.error) {
      setBulkError(parsed.error);
      return false;
    }
    setBulkError(null);
    onChange(parsed.entries);
    return true;
  };

  const switchEditMode = (next: 'table' | 'bulk') => {
    if (next === editMode) return;
    if (next === 'table' && !applyBulkText()) return;
    if (next === 'bulk') {
      setBulkText(envEntriesToLines(entries));
      setBulkError(null);
    }
    setEditMode(next);
  };

  const scrollable = entries.length >= scrollThreshold;

  return (
    <div className="flex flex-col gap-2">
      {allowBulkEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--muted-foreground)]">
            {editMode === 'bulk'
              ? 'One KEY: value per line. Values may contain spaces.'
              : `${entries.length} variable${entries.length === 1 ? '' : 's'}. Scroll when the list is long.`}
          </p>
          <div className="flex gap-1 rounded-[var(--rounded-sm)] border border-[var(--hairline)] p-0.5">
            <Button
              type="button"
              variant={editMode === 'table' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => switchEditMode('table')}
            >
              Table
            </Button>
            <Button
              type="button"
              variant={editMode === 'bulk' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => switchEditMode('bulk')}
            >
              Bulk edit
            </Button>
          </div>
        </div>
      )}

      {editMode === 'bulk' ? (
        <>
          <Textarea
            value={bulkText}
            onChange={(event) => {
              setBulkText(event.target.value);
              setBulkError(null);
            }}
            spellCheck={false}
            rows={Math.min(16, Math.max(6, bulkText.split('\n').length + 1))}
            className="min-h-40 font-mono text-[var(--code-size)]"
            aria-label="Environment variables bulk edit"
          />
          {bulkError && <p role="alert" className={INLINE_ERROR_CLASS}>{bulkError}</p>}
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={applyBulkText}>
            Apply lines
          </Button>
        </>
      ) : (
        <>
          <div className={`overflow-x-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] ${scrollable ? 'max-h-72' : ''}`}>
            <div className={scrollable ? 'max-h-72 overflow-y-auto' : ''}>
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-[var(--surface-card)]">
                  <tr className="border-b border-[var(--hairline)]">
                    <th className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)]">Key</th>
                    <th className="px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)]">Value</th>
                    <th className="w-20 px-2 py-2 text-right text-xs font-semibold text-[var(--muted-foreground)]">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry, index) => {
                    const issue = issues[index];
                    const available = suggestions.filter((key) => (
                      key === entry.key || !entries.some((other, otherIndex) => otherIndex !== index && other.key === key)
                    ));
                    return (
                      <tr key={index} className="border-b border-[var(--hairline-soft)] align-top last:border-b-0">
                        <td className="px-3 py-2">
                          <EnvKeyField
                            value={entry.key}
                            suggestions={available}
                            invalid={Boolean(issue?.key)}
                            onChange={(key) => {
                              const next = [...entries];
                              next[index] = { ...entry, key };
                              onChange(next);
                            }}
                          />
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
                        <td className="px-2 py-2 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${entry.key || 'env row'}`}
                            onClick={() => onChange(entries.filter((_, rowIndex) => rowIndex !== index))}
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              const unused = suggestions.find((key) => !entries.some((entry) => entry.key === key));
              onChange([...entries, { key: unused ?? '', value: '' }]);
            }}
          >
            Add env row
          </Button>
        </>
      )}
    </div>
  );
}

function JobEditor({
  job,
  onChange,
  onRemove,
  onMoveEarlier,
  onMoveLater,
  canMoveEarlier,
  canMoveLater,
  jobEnvSuggestions,
  projectTags,
  onCreateTag,
  nameError,
  tagsError,
  envRowIssues = [],
}: {
  job: JobPlanJob;
  onChange: (next: JobPlanJob) => void;
  onRemove: () => void;
  onMoveEarlier: () => void;
  onMoveLater: () => void;
  canMoveEarlier: boolean;
  canMoveLater: boolean;
  jobEnvSuggestions: readonly string[];
  projectTags: Tag[];
  onCreateTag: (name: string) => Promise<Tag>;
  nameError?: string;
  tagsError?: string;
  envRowIssues?: EnvIssue[];
}) {
  const nameId = useId();
  const phaseId = useId();
  const queueId = useId();
  const visibleJobEnv = visibleEnv(job.env, JOB_HIDDEN_ENV_KEYS);
  const selectedTagNames = (job.tagIds ?? [])
    .map((tagId) => projectTags.find((tag) => tag.id === tagId)?.name)
    .filter((name): name is string => Boolean(name));
  const tagsPreview = selectedTagNames.length
    ? selectedTagNames.join(', ')
    : 'No routing tags';
  return (
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4">
      <div className="mb-3 flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1.6fr)_7.5rem_minmax(12rem,1fr)]">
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
          <div className="flex flex-col gap-1">
            <label htmlFor={phaseId} className={FIELD_LABEL_CLASS}>Phase</label>
            <Select value={job.phase || 'P2'} onValueChange={(phase) => onChange({ ...job, phase })}>
              <SelectTrigger id={phaseId} className={INPUT_CLASS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {JOB_PLAN_PHASES.map((phase) => (
                  <SelectItem key={phase} value={phase}>{phase}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={queueId} className={FIELD_LABEL_CLASS}>Queue</label>
            <Input
              id={queueId}
              value={job.queue ?? ''}
              onChange={(event) => {
                const queue = event.target.value;
                onChange(queue.trim() ? { ...job, queue } : { ...job, queue: undefined });
              }}
              placeholder="Optional"
              className={INPUT_CLASS}
            />
          </div>
        </div>
        <div className="mb-3 flex flex-col gap-1">
          <span className={FIELD_LABEL_CLASS}>Routing tags</span>
          <TagSelector
            allTags={projectTags}
            selectedIds={job.tagIds ?? []}
            onSelect={(tagId) => onChange({
              ...job,
              tagIds: [...new Set([...(job.tagIds ?? []), tagId])],
            })}
            onDeselect={(tagId) => onChange({
              ...job,
              tagIds: (job.tagIds ?? []).filter((candidate) => candidate !== tagId),
            })}
            onCreate={onCreateTag}
          />
          {tagsError && <p role="alert" className={INLINE_ERROR_CLASS}>{tagsError}</p>}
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
          <EnvRows
            entries={visibleJobEnv}
            onChange={(env) => onChange({
              ...job,
              env: applyVisibleEnv(job.env, env, JOB_HIDDEN_ENV_KEYS),
            })}
            suggestions={jobEnvSuggestions}
            issues={envRowIssues}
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
  onChange,
  onRemove,
  jobEnvSuggestions,
  projectTags,
  onCreateTag,
  nameError,
  jobIssues = [],
}: {
  branch: JobPlanBranch;
  onChange: (next: JobPlanBranch) => void;
  onRemove: () => void;
  jobEnvSuggestions: readonly string[];
  projectTags: Tag[];
  onCreateTag: (name: string) => Promise<Tag>;
  nameError?: string;
  jobIssues?: { name?: string; tags?: string; env: EnvIssue[] }[];
}) {
  const branchId = useId();
  const branchModeId = useId();
  const branchMode = branch.automationMode ?? 'api';
  const phases = useMemo(() => orderedPhases(branch), [branch]);

  const queuesFor = (phase: string) => {
    const jobs = branch.jobs.filter((job) => (job.phase || 'P2') === phase);
    const named = [...new Set(jobs.map((job) => job.queue?.trim()).filter((queue): queue is string => Boolean(queue)))].sort();
    const hasUngrouped = jobs.some((job) => !job.queue?.trim());
    return hasUngrouped ? ['', ...named] : named;
  };

  const addJob = (phase: string) => onChange({
    ...branch,
    jobs: [...branch.jobs, newJob(phase)],
  });

  return (
    <section className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label htmlFor={branchId} className="text-sm font-semibold text-[var(--ink)]">Branch</label>
          <Input
            id={branchId}
            value={branch.branchName}
            onChange={(event) => onChange({ ...branch, branchName: event.target.value })}
            aria-invalid={nameError ? true : undefined}
            className={INPUT_CLASS}
          />
          {nameError && <p role="alert" className={INLINE_ERROR_CLASS}>{nameError}</p>}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:max-w-xs">
          <label htmlFor={branchModeId} className="text-sm font-semibold text-[var(--ink)]">Automation mode</label>
          <Select
            value={branchMode}
            onValueChange={(value) => onChange({
              ...branch,
              automationMode: value as typeof JOB_PLAN_AUTOMATION_MODES[number],
              jobs: branch.jobs.map((job) => ({
                ...job,
                env: removeEnv(removeEnv(job.env, AUTOMATION_MODE_KEY), JOB_PLAN_LEGACY_TAGS_KEY),
              })),
            })}
          >
            <SelectTrigger id={branchModeId} className={INPUT_CLASS}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {JOB_PLAN_AUTOMATION_MODES.map((mode) => (
                <SelectItem key={mode} value={mode}>{mode}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-[var(--muted-foreground)]">
            All jobs in this branch use the same runner mode.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={`Remove branch ${branch.branchName || 'unnamed branch'}`}
          onClick={onRemove}
        >
          Remove branch
        </Button>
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
          {queuesFor(phase).map((queue) => (
            <div key={`${phase}-${queue || 'ungrouped'}`} className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                {queue ? `Queue ${queue}` : 'No queue'}
              </p>
              {branch.jobs.filter((job) => (job.phase || 'P2') === phase && (job.queue?.trim() || '') === queue).map((job) => {
                const jobIndex = branch.jobs.indexOf(job);
                const phaseIndexes = branch.jobs
                  .map((candidate, index) => ((candidate.phase || 'P2') === phase ? index : -1))
                  .filter((index) => index >= 0);
                const phasePosition = phaseIndexes.indexOf(jobIndex);
                return (
                  <JobEditor
                    key={`${phase}-${queue}-${job.name}-${jobIndex}`}
                    job={job}
                    jobEnvSuggestions={jobEnvSuggestions}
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
  for (const branch of document.branches) {
    if (!branch.branchName.trim()) return 'Each branch needs a name.';
    if (!branch.jobs.length) return `Branch ${branch.branchName || 'unnamed'} needs a job.`;
    for (const job of branch.jobs) {
      if (!(job.tagIds ?? []).length) {
        return `Job ${job.name || 'unnamed'} needs at least one routing tag.`;
      }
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

  const selectedPlan = plans.find((plan) => plan.id === selectedId) ?? null;
  const dirty = draftDocument != null && draftSnapshot(draftKey, draftDocument) !== baselineRef.current;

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
    const document = sanitizeJobPlanDocument(JSON.parse(JSON.stringify(plan.document)) as JobPlanDocument);
    setDraftKey(plan.key);
    setDraftDocument(document);
    rememberBaseline(plan.key, document);
    setFieldErrors({});
    setCheckFields(false);
  };

  const buildDocumentForSave = (key: string, document: JobPlanDocument): JobPlanDocument => {
    const testsaurusProjectId = String(projectId);
    const branches: JobPlanBranch[] = document.branches.map((branch) => ({
      ...branch,
      automationMode: (branch.automationMode ?? (readEnv(document.env, AUTOMATION_MODE_KEY) || 'api')) as JobPlanAutomationMode,
      jobs: branch.jobs.map((job) => ({
        ...job,
        tagIds: [...(job.tagIds ?? [])],
        env: removeEnv(removeEnv(job.env, AUTOMATION_MODE_KEY), JOB_PLAN_LEGACY_TAGS_KEY),
      })),
    }));
    const branchMode = branches.length === 1 ? (branches[0].automationMode ?? 'api') : readEnv(document.env, AUTOMATION_MODE_KEY) || 'api';
    return {
      ...document,
      dialect: 'python',
      id: testsaurusProjectId,
      name: key,
      env: writeEnv(
        writeEnv(document.env, PROJECT_ID_KEY, testsaurusProjectId),
        AUTOMATION_MODE_KEY,
        branches.length === 1 ? branchMode : (readEnv(document.env, AUTOMATION_MODE_KEY) || 'api'),
      ),
      branches,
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
    if (!document.branches.length) {
      reportError('At least one branch is required.');
      return;
    }
    const planEnvInvalid = hasEnvIssues(envIssues(visibleEnv(document.env, PLAN_MANAGED_KEYS)));
    const branchInvalid = document.branches.some((branch) =>
      !branch.branchName.trim()
      || !branch.automationMode
      || branch.jobs.some((job) => !job.name.trim() || hasEnvIssues(envIssues(visibleEnv(job.env, JOB_HIDDEN_ENV_KEYS)))),
    );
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
                  Shared defaults for every job. Use bulk edit for long lists; click Apply lines before save.
                </p>
                <EnvRows
                  entries={visibleEnv(draftDocument.env, PLAN_MANAGED_KEYS)}
                  onChange={(env) => setDraftDocument({
                    ...draftDocument,
                    env: applyVisibleEnv(draftDocument.env, env, PLAN_MANAGED_KEYS),
                  })}
                  suggestions={PLAN_ENV_SUGGESTIONS}
                  issues={checkFields ? envIssues(visibleEnv(draftDocument.env, PLAN_MANAGED_KEYS)) : []}
                  allowBulkEdit
                  scrollThreshold={4}
                />
              </section>

              <p className="text-xs text-[var(--muted-foreground)]">
                Pick Testsaurus tags on each job. Test run case selection defines which cases this build runs; dispatch compiles matching refs per job.
              </p>

              <div className="flex flex-col gap-4">
                {draftDocument.branches.map((branch, index) => (
                  <BranchEditor
                    key={`${branch.branchName}-${index}`}
                    branch={branch}
                    jobEnvSuggestions={JOB_PLAN_JOB_ENV_SUGGESTIONS}
                    projectTags={projectTags}
                    onCreateTag={handleCreateTag}
                    nameError={checkFields && !branch.branchName.trim() ? 'Branch name is required.' : undefined}
                    jobIssues={checkFields ? branch.jobs.map((job) => ({
                      name: job.name.trim() ? undefined : 'Job name is required.',
                      tags: (job.tagIds ?? []).length ? undefined : 'Pick at least one routing tag.',
                      env: envIssues(visibleEnv(job.env, JOB_HIDDEN_ENV_KEYS)),
                    })) : []}
                    onChange={(next) => setDraftDocument({
                      ...draftDocument,
                      branches: draftDocument.branches.map((candidate, branchIndex) => (
                        branchIndex === index ? next : candidate
                      )),
                    })}
                    onRemove={() => setDraftDocument({
                      ...draftDocument,
                      branches: draftDocument.branches.filter((_, branchIndex) => branchIndex !== index),
                    })}
                  />
                ))}
              </div>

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
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDraftDocument({
                    ...draftDocument,
                    branches: [...draftDocument.branches, {
                      branchName: 'master',
                      automationMode: 'api',
                      jobs: [newJob('P2')],
                    }],
                  })}
                >
                  Add branch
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
