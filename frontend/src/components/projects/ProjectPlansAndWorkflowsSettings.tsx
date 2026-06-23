'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import Input from '@/components/ui/Input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/Select';
import { githubApi } from '@/lib/api/github';
import { projectsApi } from '@/lib/api/projects';
import { testSuitesApi } from '@/lib/api/test-suites';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import type { Project, RepoSummary, TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan, WorkflowSummary } from '@/types';

type WorkflowDraft = { name: string; workflowFile: string; githubRepoName: string; defaultBranch: string; isDefault: boolean };
type PlanDraft = { name: string; planKey: string; isDefault: boolean };

const EMPTY_WORKFLOW: WorkflowDraft = { name: '', workflowFile: '', githubRepoName: '', defaultBranch: '', isDefault: false };
const EMPTY_PLAN: PlanDraft = { name: '', planKey: '', isDefault: false };
const INPUT_CLASS_NAME = 'h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';
const INPUT_CLASS =
  'h-[44px] border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-3 text-[var(--body-md)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus-visible:border-[var(--hairline-strong)] focus-visible:ring-0';
const DIALOG_IDLE_STATE = { kind: null as null | 'workflow' | 'plan', id: null as number | null };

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
  const [success, setSuccess] = useState<string | null>(null);

  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [suiteId, setSuiteId] = useState<number | null>(null);
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);
  const [bambooPlans, setBambooPlans] = useState<TestSuiteBambooPlan[]>([]);

  const [project, setProject] = useState<Project | null>(null);
  const [repoOwner, setRepoOwner] = useState('');
  const [ownerSaving, setOwnerSaving] = useState(false);

  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [reposError, setReposError] = useState<string | null>(null);
  const [workflowOptions, setWorkflowOptions] = useState<Record<string, WorkflowSummary[]>>({});
  const [workflowsLoadingKey, setWorkflowsLoadingKey] = useState<string | null>(null);
  const [workflowsErrorKey, setWorkflowsErrorKey] = useState<string | null>(null);
  const [manualRepoEntry, setManualRepoEntry] = useState<Record<string, boolean>>({});
  const [manualWorkflowEntry, setManualWorkflowEntry] = useState<Record<string, boolean>>({});

  const [newWorkflow, setNewWorkflow] = useState<WorkflowDraft>(EMPTY_WORKFLOW);
  const [newPlan, setNewPlan] = useState<PlanDraft>(EMPTY_PLAN);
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
      .catch(() => {});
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

  async function fetchWorkflowsForRepo(repoName: string) {
    if (!repoName) return;
    const key = `${projectId}:${repoName}`;
    setWorkflowsLoadingKey(key);
    setWorkflowsErrorKey(null);
    try {
      const res = await githubApi.listWorkflows(projectId, repoName);
      setWorkflowOptions((prev) => ({ ...prev, [key]: res.data }));
    } catch (e: unknown) {
      setWorkflowsErrorKey(key);
    } finally {
      setWorkflowsLoadingKey(null);
    }
  }

  async function handleRefreshRepos() {
    githubApi.refresh();
    setRepos([]);
    setWorkflowOptions({});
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
      setBambooPlans([]);
      return;
    }
    const currentSuiteId = suiteId;

    async function loadSuitePlans() {
      setError(null);
      try {
        const [workflowRes, planRes] = await Promise.all([
          testSuitePlansApi.listWorkflows(projectId, currentSuiteId),
          testSuitePlansApi.listBambooPlans(projectId, currentSuiteId),
        ]);
        setWorkflows(workflowRes.data);
        setBambooPlans(planRes.data);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Failed to load suite plans and workflows.');
      }
    }

    loadSuitePlans();
  }, [projectId, suiteId]);

  async function refreshSelectedSuiteData() {
    if (!suiteId) return;
    const currentSuiteId = suiteId;
    const [workflowRes, planRes] = await Promise.all([
      testSuitePlansApi.listWorkflows(projectId, currentSuiteId),
      testSuitePlansApi.listBambooPlans(projectId, currentSuiteId),
    ]);
    setWorkflows(workflowRes.data);
    setBambooPlans(planRes.data);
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
    if (!suiteId) return;
    const name = newWorkflow.name.trim();
    const workflowFile = newWorkflow.workflowFile.trim();
    if (!name || !workflowFile) {
      setError('Workflow name and file are required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.createWorkflow(projectId, suiteId, {
        name,
        workflowFile,
        githubRepoName: newWorkflow.githubRepoName.trim() || undefined,
        defaultBranch: newWorkflow.defaultBranch.trim() || undefined,
        isDefault: newWorkflow.isDefault,
      });
      await refreshSelectedSuiteData();
      setNewWorkflow(EMPTY_WORKFLOW);
      setSuccess('Workflow added.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function saveWorkflow(workflow: TestSuiteWorkflow) {
    if (!suiteId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.updateWorkflow(projectId, suiteId, workflow.id, {
        name: workflow.name.trim(),
        workflowFile: workflow.workflowFile.trim(),
        githubRepoName: workflow.githubRepoName?.trim() || undefined,
        defaultBranch: workflow.defaultBranch?.trim() || undefined,
        isDefault: workflow.isDefault,
      });
      await refreshSelectedSuiteData();
      setSuccess('Workflow updated.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteWorkflow(workflowId: number) {
    if (!suiteId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.deleteWorkflow(projectId, suiteId, workflowId);
      await refreshSelectedSuiteData();
      setSuccess('Workflow deleted.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete workflow.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (deleteDialog.id == null) return;
    if (deleteDialog.kind === 'workflow') {
      await deleteWorkflow(deleteDialog.id);
    }
    if (deleteDialog.kind === 'plan') {
      await deletePlan(deleteDialog.id);
    }
    setDeleteDialog(DIALOG_IDLE_STATE);
  }

  function cancelDelete() {
    if (saving) return;
    setDeleteDialog(DIALOG_IDLE_STATE);
  }

  async function createPlan() {
    if (!suiteId) return;
    const name = newPlan.name.trim();
    const planKey = newPlan.planKey.trim();
    if (!name || !planKey) {
      setError('Bamboo plan name and plan key are required.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.createBambooPlan(projectId, suiteId, {
        name,
        planKey,
        isDefault: newPlan.isDefault,
      });
      await refreshSelectedSuiteData();
      setNewPlan(EMPTY_PLAN);
      setSuccess('Bamboo plan added.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to create Bamboo plan.');
    } finally {
      setSaving(false);
    }
  }

  async function savePlan(plan: TestSuiteBambooPlan) {
    if (!suiteId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.updateBambooPlan(projectId, suiteId, plan.id, {
        name: plan.name.trim(),
        planKey: plan.planKey.trim(),
        isDefault: plan.isDefault,
      });
      await refreshSelectedSuiteData();
      setSuccess('Bamboo plan updated.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to update Bamboo plan.');
    } finally {
      setSaving(false);
    }
  }

  async function deletePlan(planId: number) {
    if (!suiteId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await testSuitePlansApi.deleteBambooPlan(projectId, suiteId, planId);
      await refreshSelectedSuiteData();
      setSuccess('Bamboo plan deleted.');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to delete Bamboo plan.');
    } finally {
      setSaving(false);
    }
  }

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
          Create a test suite first, then configure GitHub workflows and Bamboo plans here.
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

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h3 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">GitHub Workflows</h3>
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
          {workflows.map((workflow, idx) => (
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
                      fetchWorkflowsForRepo(v);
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
                    const next = [...workflows];
                    next[idx] = { ...workflow, defaultBranch: e.target.value };
                    setWorkflows(next);
                  }}
                  placeholder="main"
                  className={INPUT_CLASS_NAME}
                />
                {manualWorkflowEntry[workflow.id] || !workflow.githubRepoName ? (
                  <input
                    value={workflow.workflowFile}
                    onChange={(e) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, workflowFile: e.target.value };
                      setWorkflows(next);
                    }}
                    placeholder=".github/workflows/run-tests.yml"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={workflow.workflowFile}
                    onValueChange={(v) => {
                      const next = [...workflows];
                      next[idx] = { ...workflow, workflowFile: v };
                      setWorkflows(next);
                    }}
                    disabled={workflowsLoadingKey === `${projectId}:${workflow.githubRepoName}` || !!reposError || !hasOwner}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select workflow file…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(workflowOptions[`${projectId}:${workflow.githubRepoName}`] ?? []).map((w) => (
                        <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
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
                    onClick={() => setDeleteDialog({ kind: 'workflow', id: workflow.id })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </div>
          ))}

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
                      setNewWorkflow((current) => ({ ...current, githubRepoName: v }));
                      fetchWorkflowsForRepo(v);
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
                onChange={(e) => setNewWorkflow((current) => ({ ...current, defaultBranch: e.target.value }))}
                placeholder="main"
                className={INPUT_CLASS_NAME}
              />
                {manualWorkflowEntry['new'] || !newWorkflow.githubRepoName ? (
                  <input
                    value={newWorkflow.workflowFile}
                    onChange={(e) => setNewWorkflow((current) => ({ ...current, workflowFile: e.target.value }))}
                    placeholder="run-tests.yml"
                    className={INPUT_CLASS_NAME}
                  />
                ) : (
                  <Select
                    value={newWorkflow.workflowFile}
                    onValueChange={(v) => setNewWorkflow((current) => ({ ...current, workflowFile: v }))}
                    disabled={workflowsLoadingKey === `${projectId}:${newWorkflow.githubRepoName}` || !!reposError || !hasOwner}
                  >
                    <SelectTrigger className={INPUT_CLASS_NAME}>
                      <SelectValue placeholder="Select workflow file…" />
                    </SelectTrigger>
                    <SelectContent>
                      {(workflowOptions[`${projectId}:${newWorkflow.githubRepoName}`] ?? []).map((w) => (
                        <SelectItem key={w.path} value={w.path}>{w.name} ({w.path})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              <input
                value={newWorkflow.name}
                onChange={(e) => setNewWorkflow((current) => ({ ...current, name: e.target.value }))}
                placeholder="Workflow name"
                className={INPUT_CLASS_NAME}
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

      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
        <h3 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">Bamboo Plans</h3>
        <p className="mb-4 mt-1 text-[var(--body-sm)] text-[var(--muted)]">
          Manage Bamboo plan keys and links used for Bamboo-backed automated runs.
        </p>

        <div className="space-y-3">
          {bambooPlans.map((plan, idx) => (
            <div key={plan.id} className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <input
                  value={plan.name}
                  onChange={(e) => {
                    const next = [...bambooPlans];
                    next[idx] = { ...plan, name: e.target.value };
                    setBambooPlans(next);
                  }}
                  placeholder="Plan name"
                  className={INPUT_CLASS_NAME}
                />
                <input
                  value={plan.planKey}
                  onChange={(e) => {
                    const next = [...bambooPlans];
                    next[idx] = { ...plan, planKey: e.target.value };
                    setBambooPlans(next);
                  }}
                  placeholder="ABC-DEF"
                  className={INPUT_CLASS_NAME}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-[var(--caption)] text-[var(--muted)]">
                  <input
                    type="checkbox"
                    checked={plan.isDefault}
                    onChange={(e) => {
                      const next = [...bambooPlans];
                      next[idx] = { ...plan, isDefault: e.target.checked };
                      setBambooPlans(next);
                    }}
                  />
                  Default plan
                </label>
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" size="xs" disabled={saving} onClick={() => savePlan(plan)}>
                    Save
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="xs"
                    disabled={saving}
                    onClick={() => setDeleteDialog({ kind: 'plan', id: plan.id })}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </div>
          ))}

          <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
            <p className="mb-3 text-[var(--title-sm)] font-semibold text-[var(--ink)]">Add Bamboo plan</p>
            <div className="grid gap-3 md:grid-cols-2">
              <input
                value={newPlan.name}
                onChange={(e) => setNewPlan((current) => ({ ...current, name: e.target.value }))}
                placeholder="Plan name"
                className={INPUT_CLASS_NAME}
              />
              <input
                value={newPlan.planKey}
                onChange={(e) => setNewPlan((current) => ({ ...current, planKey: e.target.value }))}
                placeholder="ABC-DEF"
                className={INPUT_CLASS_NAME}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-[var(--caption)] text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={newPlan.isDefault}
                  onChange={(e) => setNewPlan((current) => ({ ...current, isDefault: e.target.checked }))}
                />
                Set as default
              </label>
              <Button type="button" variant="cta" size="xs" disabled={saving} onClick={createPlan}>
                Add Bamboo Plan
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={deleteDialog.id != null}
        title={deleteDialog.kind === 'workflow' ? 'Delete workflow' : 'Delete Bamboo plan'}
        description={
          deleteDialog.kind === 'workflow'
            ? 'This removes the workflow mapping from the selected suite.'
            : 'This removes the Bamboo plan mapping from the selected suite.'
        }
        confirmLabel="Delete"
        confirmVariant="destructive"
        loading={saving}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}
