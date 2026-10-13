'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Input from '@/components/ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { ApiError } from '@/lib/api/client';
import { githubApi } from '@/lib/api/github';
import { projectsApi } from '@/lib/api/projects';
import { testSuitesApi } from '@/lib/api/test-suites';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import type { Project, RepoSummary, TestSuite, TestSuiteWorkflow, WorkflowSummary } from '@/types';

type WorkflowDraft = { name: string; workflowFile: string; githubRepoName: string; defaultBranch: string; isDefault: boolean };

const EMPTY_WORKFLOW: WorkflowDraft = { name: '', workflowFile: '', githubRepoName: '', defaultBranch: '', isDefault: false };
const INPUT_CLASS_NAME = 'h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';
const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';
const DIALOG_IDLE_STATE = { id: null as number | null };

type WorkflowFileFieldProps = {
  repoName: string;
  branch: string;
  value: string;
  onChange: (path: string) => void;
  options: WorkflowSummary[];
  loading: boolean;
  loadError: boolean;
  loadErrorMessage?: string | null;
  manualEntry: boolean;
  onManualEntryChange: (manual: boolean) => void;
  disabled?: boolean;
  inputClassName: string;
};

function WorkflowFileField({
  repoName,
  branch,
  value,
  onChange,
  options,
  loading,
  loadError,
  loadErrorMessage,
  manualEntry,
  onManualEntryChange,
  disabled,
  inputClassName,
}: WorkflowFileFieldProps) {
  const repoLabel = repoName.trim();
  const branchLabel = branch.trim() || 'default branch';

  if (manualEntry || !repoLabel) {
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder=".github/workflows/run-tests.yml"
          className={inputClassName}
        />
        {repoLabel ? (
          <button
            type="button"
            className="self-start text-xs text-[var(--muted-foreground)] underline-offset-2 hover:underline"
            onClick={() => onManualEntryChange(false)}
          >
            Choose from repository
          </button>
        ) : null}
      </div>
    );
  }

  const emptyList = !loading && options.length === 0;
  const selectPlaceholder = loading
    ? 'Loading workflow files…'
    : loadError
      ? 'Could not load workflow files'
      : emptyList
        ? `No workflows in ${repoLabel}@${branchLabel}`
        : 'Select workflow file…';

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Select
        value={value || undefined}
        onValueChange={onChange}
        disabled={disabled || loading || emptyList || loadError}
      >
        <SelectTrigger className={inputClassName}>
          <SelectValue placeholder={selectPlaceholder} />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-72 min-w-[var(--radix-select-trigger-width)]">
          {options.map((w) => (
            <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {emptyList && !loadError ? (
        <p className="text-[var(--caption)] text-[var(--muted)]">
          This repository has no workflow YAML under <code className="text-[var(--caption)]">.github/workflows</code> on that branch.
        </p>
      ) : null}
      {loadError ? (
        <p className="text-[var(--caption)] text-[var(--semantic-error)]" role="alert">
          {loadErrorMessage?.trim() || 'Could not load workflow files. Check your PAT and try Refresh.'}
        </p>
      ) : null}
      <button
        type="button"
        className="self-start text-xs text-[var(--muted-foreground)] underline-offset-2 hover:underline"
        onClick={() => onManualEntryChange(true)}
      >
        Enter path manually
      </button>
    </div>
  );
}

function parseGithubOwner(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (/github\.com$/i.test(url.hostname)) {
      const owner = url.pathname.replace(/^\//, '').split('/')[0];
      if (owner) return owner;
    }
  } catch {
    // not a URL — treat as plain owner name
  }
  return trimmed;
}

export default function ProjectPlansAndWorkflowsSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workflowFormError, setWorkflowFormError] = useState<string | null>(null);
  const [workflowSuccess, setWorkflowSuccess] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const githubWorkflowsSectionRef = useRef<HTMLElement>(null);

  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [suiteId, setSuiteId] = useState<number | null>(null);
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);

  const [project, setProject] = useState<Project | null>(null);
  const [repoOwner, setRepoOwner] = useState('');
  const [ownerSaving, setOwnerSaving] = useState(false);

  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<Record<string, WorkflowSummary[]>>({});
  const [workflowsLoadingKey, setWorkflowsLoadingKey] = useState<string | null>(null);
  const [workflowsErrorKey, setWorkflowsErrorKey] = useState<string | null>(null);
  const [workflowsErrorByKey, setWorkflowsErrorByKey] = useState<Record<string, string>>({});
  const [manualRepoEntry, setManualRepoEntry] = useState<Record<string, boolean>>({});
  const [manualWorkflowEntry, setManualWorkflowEntry] = useState<Record<string, boolean>>({});

  const [newWorkflow, setNewWorkflow] = useState<WorkflowDraft>(EMPTY_WORKFLOW);
  const [deleteDialog, setDeleteDialog] = useState(DIALOG_IDLE_STATE);

  const selectedSuite = useMemo(() => suites.find((suite) => suite.id === suiteId) ?? null, [suites, suiteId]);
  const hasOwner = !!(project?.githubRepoOwner?.trim());

  useEffect(() => {
    async function loadSuites() {
      setLoading(true);
      setError(null);
      try {
        const res = await testSuitesApi.list(projectId);
        setSuites(res.data);
        if (res.data.length) {
          const defaultSuite = res.data.find((suite) => suite.isDefault) ?? res.data[0];
          setSuiteId(defaultSuite.id);
        } else {
          setSuiteId(null);
        }
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load test suites.');
      } finally {
        setLoading(false);
      }
    }

    loadSuites();
  }, [projectId]);

  useEffect(() => {
    projectsApi
      .get(projectId)
      .then((res) => {
        setProject(res.data);
        setRepoOwner(res.data.githubRepoOwner ?? '');
      })
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : 'Failed to load project settings.');
      });
  }, [projectId]);

  useEffect(() => {
    if (!project?.githubRepoOwner?.trim()) {
      setRepos([]);
      return;
    }
    let cancelled = false;
    (async () => {
      setReposLoading(true);
      setReposError(null);
      try {
        const res = await githubApi.listRepos(projectId);
        if (!cancelled) setRepos(res.data);
      } catch (e: unknown) {
        if (!cancelled) setReposError(e instanceof Error ? e.message : 'Failed to load repositories.');
      } finally {
        if (!cancelled) setReposLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [projectId, project?.githubRepoOwner]);

  function workflowOptionsKey(repoName: string, branch?: string | null) {
    const ref = branch?.trim();
    return ref ? `${projectId}:${repoName}:${ref}` : `${projectId}:${repoName}:default`;
  }

  function reportWorkflowFormError(message: string) {
    setWorkflowFormError(message);
    requestAnimationFrame(() => {
      githubWorkflowsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function clearWorkflowFormError() {
    setWorkflowFormError(null);
  }

  async function fetchWorkflowsForRepo(repoName: string, branch?: string | null) {
    if (!repoName) return;
    const key = workflowOptionsKey(repoName, branch);
    setWorkflowsLoadingKey(key);
    setWorkflowsErrorKey(null);
    setWorkflowsErrorByKey((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      const res = await githubApi.listWorkflows(projectId, repoName, branch);
      setWorkflowOptions((prev) => ({ ...prev, [key]: res.data }));
    } catch (e: unknown) {
      setWorkflowsErrorKey(key);
      const message = e instanceof ApiError ? e.message : 'Failed to load workflow files.';
      setWorkflowsErrorByKey((prev) => ({ ...prev, [key]: message }));
      setWorkflowOptions((prev) => ({ ...prev, [key]: [] }));
    } finally {
      setWorkflowsLoadingKey(null);
    }
  }

  async function handleRefreshRepos() {
    githubApi.refresh();
    setRepos([]);
    setWorkflowOptions({});
    setWorkflowsErrorKey(null);
    setWorkflowsErrorByKey({});
    if (project?.githubRepoOwner?.trim()) {
      setReposLoading(true);
      setReposError(null);
      try {
        const res = await githubApi.listRepos(projectId);
        setRepos(res.data);
      } catch (e: unknown) {
        setReposError(e instanceof Error ? e.message : 'Failed to load repositories.');
      } finally {
        setReposLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!suiteId) {
      setWorkflows([]);
      return;
    }
    const currentSuiteId = suiteId;

    async function loadSuitePlans() {
      setError(null);
      try {
        const workflowRes = await testSuitePlansApi.listWorkflows(projectId, currentSuiteId);
        setWorkflows(workflowRes.data);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load suite workflows.');
      }
    }

    loadSuitePlans();
  }, [projectId, suiteId]);

  useEffect(() => {
    const seen = new Set<string>();
    for (const workflow of workflows) {
      const repoName = workflow.githubRepoName?.trim();
      if (!repoName) continue;
      const key = workflowOptionsKey(repoName, workflow.defaultBranch);
      if (seen.has(key)) continue;
      seen.add(key);
      void fetchWorkflowsForRepo(repoName, workflow.defaultBranch);
    }
  }, [projectId, workflows]);

  async function refreshSelectedSuiteData() {
    if (!suiteId) return;
    const currentSuiteId = suiteId;
    const workflowRes = await testSuitePlansApi.listWorkflows(projectId, currentSuiteId);
    setWorkflows(workflowRes.data);
  }

  async function handleSaveOwner() {
    setOwnerSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const parsed = parseGithubOwner(repoOwner);
      const res = await projectsApi.update(projectId, { githubRepoOwner: parsed || null });
      setProject(res.data);
      setRepoOwner(res.data.githubRepoOwner ?? '');
      setSuccess('GitHub owner saved.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to save GitHub owner.');
    } finally {
      setOwnerSaving(false);
    }
  }

  async function createWorkflow() {
    if (!suiteId) {
      reportWorkflowFormError('Select a test suite before adding a workflow.');
      return;
    }
    const name = newWorkflow.name.trim();
    const workflowFile = newWorkflow.workflowFile.trim();
    const repoName = newWorkflow.githubRepoName.trim();
    if (!name && !workflowFile) {
      reportWorkflowFormError('Workflow name and workflow file are required.');
      return;
    }
    if (!name) {
      reportWorkflowFormError('Enter a workflow name (display label for this mapping).');
      return;
    }
    if (!workflowFile) {
      reportWorkflowFormError('Select a workflow file or use Enter path manually.');
      return;
    }
    if (!repoName) {
      reportWorkflowFormError('Select a GitHub repository for this workflow.');
      return;
    }

    setSaving(true);
    clearWorkflowFormError();
    setWorkflowSuccess(null);
    try {
      await testSuitePlansApi.createWorkflow(projectId, suiteId, {
        name,
        workflowFile,
        githubRepoName: repoName,
        defaultBranch: newWorkflow.defaultBranch.trim() || undefined,
        isDefault: newWorkflow.isDefault,
      });
      await refreshSelectedSuiteData();
      setNewWorkflow(EMPTY_WORKFLOW);
      setWorkflowSuccess('Workflow added.');
    } catch (e: unknown) {
      reportWorkflowFormError(e instanceof Error ? e.message : 'Failed to create workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function saveWorkflow(workflow: TestSuiteWorkflow) {
    if (!suiteId) return;
    setSaving(true);
    clearWorkflowFormError();
    setWorkflowSuccess(null);
    try {
      await testSuitePlansApi.updateWorkflow(projectId, suiteId, workflow.id, {
        name: workflow.name.trim(),
        workflowFile: workflow.workflowFile.trim(),
        githubRepoName: workflow.githubRepoName?.trim() || undefined,
        defaultBranch: workflow.defaultBranch?.trim() || undefined,
        isDefault: workflow.isDefault,
      });
      await refreshSelectedSuiteData();
      setWorkflowSuccess('Workflow updated.');
    } catch (e: unknown) {
      reportWorkflowFormError(e instanceof Error ? e.message : 'Failed to update workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteWorkflow(workflowId: number) {
    if (!suiteId) return;
    setSaving(true);
    clearWorkflowFormError();
    setWorkflowSuccess(null);
    try {
      await testSuitePlansApi.deleteWorkflow(projectId, suiteId, workflowId);
      await refreshSelectedSuiteData();
      setWorkflowSuccess('Workflow deleted.');
    } catch (e: unknown) {
      reportWorkflowFormError(e instanceof Error ? e.message : 'Failed to delete workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (deleteDialog.id == null) return;
    await deleteWorkflow(deleteDialog.id);
    setDeleteDialog(DIALOG_IDLE_STATE);
  }

  function cancelDelete() {
    if (saving) return;
    setDeleteDialog(DIALOG_IDLE_STATE);
  }

  const newWorkflowListKey = workflowOptionsKey(newWorkflow.githubRepoName, newWorkflow.defaultBranch);

  if (loading) {
    return <div className="p-8 text-[var(--body)]">Loading…</div>;
  }

  if (!suites.length) {
    return (
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          Plans and Workflows
        </h2>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Create a test suite first, then configure GitHub workflows here.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h2 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
          Plans and Workflows
        </h2>
        <p className="mb-4 mt-2 text-[var(--body-md)] text-[var(--body)]">
          Select a suite and manage default and available integration targets for automated test runs.
        </p>

        {error && (
          <div aria-live="polite" className="mb-4 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]">
            {error}
          </div>
        )}
        {success && (
          <div aria-live="polite" className="mb-4 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]">
            {success}
          </div>
        )}

        <div>
          <label htmlFor="suite-select" className="mb-2 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Test Suite
          </label>
          <select
            id="suite-select"
            value={suiteId ?? ''}
            onChange={(e) => setSuiteId(Number(e.target.value))}
            className={`${INPUT_CLASS_NAME} w-full`}
          >
            {suites.map((suite) => (
              <option key={suite.id} value={suite.id}>
                {suite.name}
              </option>
            ))}
          </select>
          {selectedSuite?.description && (
            <p className="mt-2 text-[var(--caption)] text-[var(--muted)]">{selectedSuite.description}</p>
          )}
        </div>
      </section>

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <div className="flex items-center gap-3">
          <h3 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">
            GitHub
          </h3>
          {project?.githubRepoOwner ? (
            <span className="inline-flex items-center gap-1 text-[var(--caption)] font-medium text-[var(--semantic-success)]">
              <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              Connected
            </span>
          ) : (
            <span className="text-[var(--caption)] text-[var(--muted)]">Not configured</span>
          )}
        </div>
        <p className="mt-2 text-[var(--body-md)] text-[var(--body)]">
          Set the GitHub organisation or user account that owns the repositories used by this project's workflows.
        </p>

        <div className="mt-4 space-y-4">
          <div className="space-y-1">
            <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Organisation / Owner
            </label>
            <Input
              className={INPUT_CLASS}
              type="text"
              value={repoOwner}
              onChange={(e) => setRepoOwner(e.target.value)}
              placeholder="e.g. https://github.com/my-org or my-org"
            />
            <p className="text-[var(--caption)] text-[var(--muted)]">
              Paste a full GitHub URL (e.g. <code>https://github.com/my-org</code>) or just the owner name. Repository names are set per-workflow below.
            </p>
          </div>

          <p className="text-[var(--body-sm)] text-[var(--muted)]">
            Make sure your GitHub Personal Access Token is saved in{' '}
            <a href="/settings/integrations" className="underline hover:text-[var(--ink)]">
              Settings → Integrations
            </a>
            . It is used when dispatching workflows.
          </p>

          <div>
            <Button type="button" variant="cta" size="sm" disabled={ownerSaving} onClick={handleSaveOwner}>
              {ownerSaving ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </div>
      </section>

      <section
        ref={githubWorkflowsSectionRef}
        className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6"
      >
        <h3 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">GitHub Workflows</h3>
        {workflowFormError && (
          <div
            aria-live="polite"
            className="mt-3 rounded-[var(--rounded-md)] border border-[var(--destructive)]/25 bg-[var(--destructive)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--destructive)]"
            role="alert"
          >
            {workflowFormError}
          </div>
        )}
        {workflowSuccess && (
          <div
            aria-live="polite"
            className="mt-3 rounded-[var(--rounded-md)] border border-[var(--semantic-success)]/25 bg-[var(--semantic-success)]/10 px-3 py-2 text-[var(--body-sm)] text-[var(--semantic-success)]"
          >
            {workflowSuccess}
          </div>
        )}
        <div className="mb-4 mt-1 flex items-center justify-between">
          <p className="text-[var(--body-sm)] text-[var(--muted)]">
            These map to workflow files used when dispatching automated GitHub runs.
          </p>
          <Button type="button" variant="secondary" size="xs" onClick={handleRefreshRepos} disabled={reposLoading}>
            {reposLoading ? 'Loading…' : 'Refresh'}
          </Button>
        </div>

        {reposError && (
          <p className="mb-4 text-[var(--caption)] text-[var(--semantic-error)]" role="alert">
            {reposError}{' '}
            <button type="button" className="underline" onClick={handleRefreshRepos}>Retry</button>
          </p>
        )}

        {!hasOwner && (
          <p className="mb-4 text-[var(--caption)] text-[var(--muted)]">
            Save the GitHub owner above first to enable repository selection.
          </p>
        )}

        <div className="space-y-3">
          {workflows.map((workflow, idx) => {
            const workflowListKey = workflowOptionsKey(workflow.githubRepoName ?? '', workflow.defaultBranch);
            return (
            <div key={workflow.id} className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
              <div className="grid gap-3 md:grid-cols-2">
                {manualRepoEntry[workflow.id] || reposError || !hasOwner ? (
                  <input
                    value={workflow.githubRepoName ?? ''}
                    onChange={(e) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, githubRepoName: e.target.value };
                      setWorkflows(next);
                    }}
                    placeholder="repository-name"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={workflow.githubRepoName ?? ''}
                    onValueChange={(v) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, githubRepoName: v };
                      setWorkflows(next);
                      fetchWorkflowsForRepo(v, workflow.defaultBranch);
                    }}
                    disabled={reposLoading}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select repository…" />
                    </SelectTrigger>
                    <SelectContent>
                      {repos.map((r) => (
                        <SelectItem key={r.fullName} value={r.name}>{r.fullName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <input
                  value={workflow.defaultBranch ?? ''}
                  onChange={(e) => {
                    const branch = e.target.value;
                    const next = [...workflows];
                    next[idx] = { ...workflow, defaultBranch: branch };
                    setWorkflows(next);
                    if (workflow.githubRepoName?.trim()) {
                      fetchWorkflowsForRepo(workflow.githubRepoName, branch);
                    }
                  }}
                  placeholder="master"
                  className={INPUT_CLASS_NAME}
                />
                <WorkflowFileField
                  repoName={workflow.githubRepoName ?? ''}
                  branch={workflow.defaultBranch ?? ''}
                  value={workflow.workflowFile}
                  onChange={(v) => {
                    const next = [...workflows];
                    next[idx] = { ...workflow, workflowFile: v };
                    setWorkflows(next);
                  }}
                  options={workflowOptions[workflowListKey] ?? []}
                  loading={workflowsLoadingKey === workflowListKey}
                  loadError={workflowsErrorKey === workflowListKey}
                  loadErrorMessage={workflowsErrorByKey[workflowListKey]}
                  manualEntry={!!manualWorkflowEntry[workflow.id]}
                  onManualEntryChange={(manual) => {
                    setManualWorkflowEntry((prev) => ({ ...prev, [workflow.id]: manual }));
                  }}
                  disabled={!!reposError || !hasOwner}
                  inputClassName={INPUT_CLASS_NAME}
                />
                <input
                  value={workflow.name}
                  onChange={(e) => {
                    const next = [...workflows];
                    next[idx] = { ...workflow, name: e.target.value };
                    setWorkflows(next);
                  }}
                  placeholder="Workflow name"
                  className={INPUT_CLASS_NAME}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-[var(--caption)] text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={workflow.isDefault}
                    onChange={(e) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, isDefault: e.target.checked };
                      setWorkflows(next);
                    }}
                  />
                  Default workflow
                </label>
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" size="xs" disabled={saving} onClick={() => saveWorkflow(workflow)}>
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="xs"
                    disabled={saving}
                    onClick={() => setDeleteDialog({ id: workflow.id })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </div>
            );
          })}

          <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
            <p className="mb-3 text-[var(--title-sm)] font-semibold text-[var(--ink)]">Add workflow</p>
            <div className="grid gap-3 md:grid-cols-2">
                {manualRepoEntry['new'] || reposError || !hasOwner ? (
                  <input
                    value={newWorkflow.githubRepoName}
                    onChange={(e) => setNewWorkflow((current) => ({ ...current, githubRepoName: e.target.value }))}
                    placeholder="repository-name"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={newWorkflow.githubRepoName}
                    onValueChange={(v) => {
                      setNewWorkflow((current) => {
                        fetchWorkflowsForRepo(v, current.defaultBranch);
                        return { ...current, githubRepoName: v };
                      });
                    }}
                    disabled={reposLoading}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select repository…" />
                    </SelectTrigger>
                    <SelectContent>
                      {repos.map((r) => (
                        <SelectItem key={r.fullName} value={r.name}>{r.fullName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              <input
                value={newWorkflow.defaultBranch}
                onChange={(e) => {
                  const branch = e.target.value;
                  setNewWorkflow((current) => {
                    if (current.githubRepoName.trim()) {
                      fetchWorkflowsForRepo(current.githubRepoName, branch);
                    }
                    return { ...current, defaultBranch: branch };
                  });
                }}
                placeholder="master"
                className={INPUT_CLASS_NAME}
              />
                <WorkflowFileField
                  repoName={newWorkflow.githubRepoName}
                  branch={newWorkflow.defaultBranch}
                  value={newWorkflow.workflowFile}
                  onChange={(v) => setNewWorkflow((current) => ({ ...current, workflowFile: v }))}
                  options={workflowOptions[newWorkflowListKey] ?? []}
                  loading={workflowsLoadingKey === newWorkflowListKey}
                  loadError={workflowsErrorKey === newWorkflowListKey}
                  loadErrorMessage={workflowsErrorByKey[newWorkflowListKey]}
                  manualEntry={!!manualWorkflowEntry.new}
                  onManualEntryChange={(manual) => {
                    setManualWorkflowEntry((prev) => ({ ...prev, new: manual }));
                  }}
                  disabled={!!reposError || !hasOwner}
                  inputClassName={INPUT_CLASS_NAME}
                />
              <input
                value={newWorkflow.name}
                onChange={(e) => {
                  clearWorkflowFormError();
                  setNewWorkflow((current) => ({ ...current, name: e.target.value }));
                }}
                placeholder="Workflow name"
                className={INPUT_CLASS_NAME}
                aria-invalid={workflowFormError?.includes('workflow name') ?? undefined}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-[var(--caption)] text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={newWorkflow.isDefault}
                  onChange={(e) => setNewWorkflow((current) => ({ ...current, isDefault: e.target.checked }))}
                />
                Set as default
              </label>
              <Button type="button" variant="cta" size="xs" disabled={saving} onClick={createWorkflow}>
                Add Workflow
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={deleteDialog.id != null}
        title="Delete workflow"
        description="This removes the workflow mapping from the selected suite."
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}
