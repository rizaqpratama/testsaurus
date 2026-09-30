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
import type {
  JobPlanBranch,
  JobPlanDocument,
  JobPlanEnvEntry,
  JobPlanJob,
  ProjectJobPlan,
} from '@/types';
import {
  JOB_PLAN_AUTOMATION_MODES,
  JOB_PLAN_JOB_ENV_SUGGESTIONS,
  JOB_PLAN_PHASES,
  JOB_PLAN_PLAN_ENV_SUGGESTIONS,
} from '@/types';

const INPUT_CLASS =
  'h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';

const PROJECT_ID_KEY = 'NV_QA_PROJECT_ID';
const AUTOMATION_MODE_KEY = 'NV_QA_AUTOMATION_MODE';
const PLAN_MANAGED_KEYS = [PROJECT_ID_KEY, AUTOMATION_MODE_KEY] as const;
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
    { key: 'NV_QA_TAGS', value: '' },
    { key: 'NV_SYSTEM_ID', value: 'sg' },
  ];
}

function newJob(phase: string): JobPlanJob {
  return {
    name: 'New job',
    phase,
    env: defaultJobEnv(),
  };
}

function emptyDocument(key = ''): JobPlanDocument {
  return {
    dialect: 'python',
    id: '',
    name: key,
    env: [
      { key: 'NV_QA_BUILD_NAME', value: 'qa' },
      { key: PROJECT_ID_KEY, value: '' },
      { key: 'NV_QA_PARALLEL', value: '1' },
      { key: 'NV_QA_PRIORITY', value: 'P0 or P1' },
      { key: AUTOMATION_MODE_KEY, value: 'api' },
    ],
    branches: [{
      branchName: 'master',
      jobs: [newJob('P2')],
    }],
  };
}

function draftSnapshot(key: string, document: JobPlanDocument) {
  return JSON.stringify({ key, document });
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
  suggestions,
}: {
  entries: JobPlanEnvEntry[];
  onChange: (next: JobPlanEnvEntry[]) => void;
  suggestions: readonly string[];
}) {
  const listId = useId();
  return (
    <div className="flex flex-col gap-2">
      {entries.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
          <span className="text-xs font-semibold text-[var(--muted-foreground)]">Key</span>
          <span className="text-xs font-semibold text-[var(--muted-foreground)]">Value</span>
          <span className="sr-only">Remove</span>
        </div>
      )}
      {entries.map((entry, index) => (
        <div key={`${entry.key}-${index}`} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto]">
          <Input
            list={listId}
            value={entry.key}
            onChange={(event) => {
              const next = [...entries];
              next[index] = { ...entry, key: event.target.value };
              onChange(next);
            }}
            aria-label={entry.key ? `${entry.key} key` : 'Env key'}
            className={INPUT_CLASS}
          />
          <Input
            value={entry.value}
            onChange={(event) => {
              const next = [...entries];
              next[index] = { ...entry, value: event.target.value };
              onChange(next);
            }}
            aria-label={entry.key ? `${entry.key} value` : 'Env value'}
            className={INPUT_CLASS}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Remove ${entry.key || 'env row'}`}
            onClick={() => onChange(entries.filter((_, rowIndex) => rowIndex !== index))}
          >
            Remove
          </Button>
        </div>
      ))}
      <datalist id={listId}>
        {suggestions.map((key) => <option key={key} value={key} />)}
      </datalist>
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
    </div>
  );
}

function JobEditor({
  job,
  planMode,
  onChange,
  onRemove,
  jobEnvSuggestions,
}: {
  job: JobPlanJob;
  planMode: string;
  onChange: (next: JobPlanJob) => void;
  onRemove: () => void;
  jobEnvSuggestions: readonly string[];
}) {
  const jobMode = readEnv(job.env, AUTOMATION_MODE_KEY);
  const modeId = useId();
  return (
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--canvas-soft)] p-4">
      <div className="mb-3 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_110px_minmax(0,1fr)_auto]">
        <Input
          value={job.name}
          onChange={(event) => onChange({ ...job, name: event.target.value })}
          aria-label="Job name"
          className={INPUT_CLASS}
        />
        <Select value={job.phase || 'P2'} onValueChange={(phase) => onChange({ ...job, phase })}>
          <SelectTrigger className={INPUT_CLASS} aria-label="Phase">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {JOB_PLAN_PHASES.map((phase) => (
              <SelectItem key={phase} value={phase}>{phase}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input
          value={job.queue ?? ''}
          onChange={(event) => {
            const queue = event.target.value;
            onChange(queue.trim() ? { ...job, queue } : { ...job, queue: undefined });
          }}
          aria-label="Queue"
          placeholder="Queue (optional)"
          className={INPUT_CLASS}
        />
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
      <div className="mb-3 flex max-w-xs flex-col gap-2">
        <label htmlFor={modeId} className="text-sm font-semibold text-[var(--ink)]">Automation mode</label>
        <Select
          value={jobMode || 'inherit'}
          onValueChange={(value) => onChange({
            ...job,
            env: value === 'inherit'
              ? removeEnv(job.env, AUTOMATION_MODE_KEY)
              : writeEnv(job.env, AUTOMATION_MODE_KEY, value),
          })}
        >
          <SelectTrigger id={modeId} className={INPUT_CLASS}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="inherit">Same as plan ({planMode || 'api'})</SelectItem>
            {JOB_PLAN_AUTOMATION_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>{mode}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <EnvRows
        entries={visibleEnv(job.env, [AUTOMATION_MODE_KEY])}
        onChange={(env) => onChange({
          ...job,
          env: applyVisibleEnv(job.env, env, [AUTOMATION_MODE_KEY]),
        })}
        suggestions={jobEnvSuggestions}
      />
    </div>
  );
}

function BranchEditor({
  branch,
  planMode,
  onChange,
  onRemove,
  jobEnvSuggestions,
}: {
  branch: JobPlanBranch;
  planMode: string;
  onChange: (next: JobPlanBranch) => void;
  onRemove: () => void;
  jobEnvSuggestions: readonly string[];
}) {
  const branchId = useId();
  const phases = useMemo(() => {
    const present = new Set(branch.jobs.map((job) => job.phase || 'P2'));
    const known = JOB_PLAN_PHASES.filter((phase) => present.has(phase));
    const extra = [...present].filter((phase) => !JOB_PLAN_PHASES.includes(phase as typeof JOB_PLAN_PHASES[number]));
    return [...known, ...extra];
  }, [branch.jobs]);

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
            className={INPUT_CLASS}
          />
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
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Phase {phase}</h3>
            <Button type="button" variant="outline" size="sm" onClick={() => addJob(phase)}>
              Add job
            </Button>
          </div>
          {queuesFor(phase).map((queue) => (
            <div key={`${phase}-${queue || 'ungrouped'}`} className="flex flex-col gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                {queue ? `Queue ${queue}` : 'No queue'}
              </p>
              {branch.jobs.filter((job) => (job.phase || 'P2') === phase && (job.queue?.trim() || '') === queue).map((job) => (
                <JobEditor
                  key={`${phase}-${queue}-${job.name}`}
                  job={job}
                  planMode={planMode}
                  jobEnvSuggestions={jobEnvSuggestions}
                  onChange={(next) => onChange({
                    ...branch,
                    jobs: branch.jobs.map((candidate) => (candidate === job ? next : candidate)),
                  })}
                  onRemove={() => onChange({
                    ...branch,
                    jobs: branch.jobs.filter((candidate) => candidate !== job),
                  })}
                />
              ))}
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

type FieldErrors = { key?: string; id?: string };
type PendingLeave =
  | { kind: 'select'; plan: ProjectJobPlan }
  | { kind: 'create' }
  | { kind: 'import' };

export default function ProjectJobPlansSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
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
  const projectIdRef = useRef<HTMLInputElement>(null);

  const selectedPlan = plans.find((plan) => plan.id === selectedId) ?? null;
  const planMode = draftDocument ? readEnv(draftDocument.env, AUTOMATION_MODE_KEY) || 'api' : 'api';
  const dirty = draftDocument != null && draftSnapshot(draftKey, draftDocument) !== baselineRef.current;

  const reportError = (message: string) => {
    setSuccess(null);
    setError(message);
  };

  const reportSuccess = (message: string) => {
    setError(null);
    setSuccess(message);
  };

  const rememberBaseline = (key: string, document: JobPlanDocument) => {
    baselineRef.current = draftSnapshot(key, document);
  };

  const applyPlanDraft = (plan: ProjectJobPlan) => {
    const document = JSON.parse(JSON.stringify(plan.document)) as JobPlanDocument;
    setDraftKey(plan.key);
    setDraftDocument(document);
    rememberBaseline(plan.key, document);
    setFieldErrors({});
  };

  const buildDocumentForSave = (key: string, document: JobPlanDocument): JobPlanDocument => {
    const runnerProjectId = document.id.trim();
    const mode = readEnv(document.env, AUTOMATION_MODE_KEY) || 'api';
    return {
      ...document,
      dialect: 'python',
      id: runnerProjectId,
      name: key,
      env: writeEnv(writeEnv(document.env, PROJECT_ID_KEY, runnerProjectId), AUTOMATION_MODE_KEY, mode),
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
    const document = emptyDocument();
    setSelectedId(null);
    setIsNewDraft(true);
    setDraftKey('');
    setDraftDocument(document);
    rememberBaseline('', document);
    setFieldErrors({});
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
      ...(!document.id.trim() ? { id: 'Project id is required.' } : {}),
    };
    if (nextFieldErrors.key || nextFieldErrors.id) {
      setFieldErrors(nextFieldErrors);
      setSuccess(null);
      const target = nextFieldErrors.key ? planCodeRef.current : projectIdRef.current;
      target?.focus();
      target?.scrollIntoView({ block: 'center' });
      return;
    }
    if (!document.branches.length) {
      reportError('At least one branch is required.');
      return;
    }

    setSaving(true);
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
            A job plan is the YAML the runner reads. Set the plan code, the runner project id, and a default mode of api, web, or mobile. A job can use a different mode. GitHub secrets stay in the workflow.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => requestLeave({ kind: 'import' })} disabled={saving}>Import YAML</Button>
          <Button type="button" onClick={() => requestLeave({ kind: 'create' })} disabled={saving}>New plan</Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 px-4 py-3 text-sm text-[var(--destructive)]">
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
        <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-2">
            {plans.length === 0 && !isNewDraft ? (
              <p className="text-sm text-[var(--muted-foreground)]">No job plans yet.</p>
            ) : plans.map((plan) => (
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
                <span className="mt-1 block text-[var(--muted-foreground)]">Project id {plan.document.id || '—'}</span>
              </button>
            ))}
            {isNewDraft && (
              <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-strong)] px-3 py-2 text-sm text-[var(--ink)]">
                <span className="font-semibold">New plan</span>
                <span className="mt-1 block text-[var(--muted-foreground)]">Draft</span>
              </div>
            )}
          </aside>

          {draftDocument ? (
            <div className="flex flex-col gap-6">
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
                    <p id="job-plan-code-error" role="alert" className="text-sm text-[var(--destructive)]">
                      {fieldErrors.key}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="job-plan-project-id" className="text-sm font-semibold text-[var(--ink)]">Project id</label>
                  <Input
                    id="job-plan-project-id"
                    ref={projectIdRef}
                    value={draftDocument.id}
                    onChange={(event) => {
                      const projectIdValue = event.target.value;
                      setDraftDocument({
                        ...draftDocument,
                        id: projectIdValue,
                        env: writeEnv(draftDocument.env, PROJECT_ID_KEY, projectIdValue),
                      });
                      setFieldErrors((current) => ({ ...current, id: undefined }));
                    }}
                    aria-invalid={fieldErrors.id ? true : undefined}
                    aria-describedby={fieldErrors.id ? 'job-plan-project-id-error job-plan-project-id-hint' : 'job-plan-project-id-hint'}
                    className={INPUT_CLASS}
                  />
                  <p id="job-plan-project-id-hint" className="text-xs text-[var(--muted-foreground)]">
                    Runner project id, for example 5. This is also written as NV_QA_PROJECT_ID.
                  </p>
                  {fieldErrors.id && (
                    <p id="job-plan-project-id-error" role="alert" className="text-sm text-[var(--destructive)]">
                      {fieldErrors.id}
                    </p>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:col-span-2">
                  <label htmlFor="job-plan-mode" className="text-sm font-semibold text-[var(--ink)]">Automation mode</label>
                  <Select
                    value={planMode}
                    onValueChange={(value) => setDraftDocument({
                      ...draftDocument,
                      env: writeEnv(draftDocument.env, AUTOMATION_MODE_KEY, value),
                    })}
                  >
                    <SelectTrigger id="job-plan-mode" className={INPUT_CLASS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {JOB_PLAN_AUTOMATION_MODES.map((mode) => (
                        <SelectItem key={mode} value={mode}>{mode}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </section>

              <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
                <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">Plan env</h2>
                <EnvRows
                  entries={visibleEnv(draftDocument.env, PLAN_MANAGED_KEYS)}
                  onChange={(env) => setDraftDocument({
                    ...draftDocument,
                    env: applyVisibleEnv(draftDocument.env, env, PLAN_MANAGED_KEYS),
                  })}
                  suggestions={PLAN_ENV_SUGGESTIONS}
                />
              </section>

              <div className="flex flex-col gap-4">
                {draftDocument.branches.map((branch, index) => (
                  <BranchEditor
                    key={`${branch.branchName}-${index}`}
                    branch={branch}
                    planMode={planMode}
                    jobEnvSuggestions={JOB_PLAN_JOB_ENV_SUGGESTIONS}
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
              Paste a job plan with id and name. id is the runner project id. Files that use project_id are rejected.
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
              className="min-h-[320px] w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 font-mono text-sm text-[var(--ink)] outline-none focus-visible:border-[var(--hairline-strong)]"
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
