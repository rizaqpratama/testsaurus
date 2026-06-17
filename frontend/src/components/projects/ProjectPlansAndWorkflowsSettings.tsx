'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { testSuitesApi } from '@/lib/api/test-suites';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import type { TestSuite, TestSuiteWorkflow, TestSuiteBambooPlan } from '@/types';

type WorkflowDraft = { name: string; workflowFile: string; githubRepoName: string; defaultBranch: string; isDefault: boolean };
type PlanDraft = { name: string; planKey: string; isDefault: boolean };

const EMPTY_WORKFLOW: WorkflowDraft = { name: '', workflowFile: '', githubRepoName: '', defaultBranch: '', isDefault: false };
const EMPTY_PLAN: PlanDraft = { name: '', planKey: '', isDefault: false };
const INPUT_CLASS_NAME = 'h-[44px] rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-4 py-2 text-[var(--body-md)] text-[var(--ink)] outline-none transition-colors focus-visible:border-[var(--hairline-strong)] focus-visible:ring-3 focus-visible:ring-[var(--hairline)]/70';
const DIALOG_IDLE_STATE = { kind: null as null | 'workflow' | 'plan', id: null as number | null };

export default function ProjectPlansAndWorkflowsSettings({ projectId }: { projectId: number }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [suiteId, setSuiteId] = useState<number | null>(null);
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);
  const [bambooPlans, setBambooPlans] = useState<TestSuiteBambooPlan[]>([]);

  const [newWorkflow, setNewWorkflow] = useState<WorkflowDraft>(EMPTY_WORKFLOW);
  const [newPlan, setNewPlan] = useState<PlanDraft>(EMPTY_PLAN);
  const [deleteDialog, setDeleteDialog] = useState(DIALOG_IDLE_STATE);

  const selectedSuite = useMemo(() => suites.find((suite) => suite.id === suiteId) ?? null, [suites, suiteId]);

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
        <h3 className="font-display text-[var(--display-sm)] font-normal leading-[1.3] tracking-[-0.11px] text-[var(--ink)]">GitHub Workflows</h3>
        <p className="mb-4 mt-1 text-[var(--body-sm)] text-[var(--muted)]">
          These map to workflow files used when dispatching automated GitHub runs.
        </p>

        <div className="space-y-3">
          {workflows.map((workflow, idx) => (
            <div key={workflow.id} className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
              <div className="grid gap-3 md:grid-cols-2">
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
              <input
                value={newWorkflow.name}
                onChange={(e) => setNewWorkflow((current) => ({ ...current, name: e.target.value }))}
                placeholder="Workflow name"
                className={INPUT_CLASS_NAME}
              />
              <input
                value={newWorkflow.workflowFile}
                onChange={(e) => setNewWorkflow((current) => ({ ...current, workflowFile: e.target.value }))}
                placeholder="run-tests.yml"
                className={INPUT_CLASS_NAME}
              />
              <input
                value={newWorkflow.githubRepoName}
                onChange={(e) => setNewWorkflow((current) => ({ ...current, githubRepoName: e.target.value }))}
                placeholder="repository-name"
                className={INPUT_CLASS_NAME}
              />
              <input
                value={newWorkflow.defaultBranch}
                onChange={(e) => setNewWorkflow((current) => ({ ...current, defaultBranch: e.target.value }))}
                placeholder="main"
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
