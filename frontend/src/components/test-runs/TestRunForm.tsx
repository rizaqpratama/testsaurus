'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { testRunsApi } from '@/lib/api/test-runs';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import { projectJobPlansApi } from '@/lib/api/project-job-plans';
import { githubApi } from '@/lib/api/github';
import type { Folder, ProjectJobPlan, TestCase, TestSuite, TestSuiteWorkflow } from '@/types';
import { jobPlanAcceptsBranch, buildPlanRoutingIndex, summarizePlanRoutingSelection } from '@/types';
import { buildDraftExecutionPlan, buildTagNameById } from '@/lib/job-plan-preview';
import { cn } from '@/lib/cn';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import TestCaseSelectionExplorer from '@/components/test-cases/TestCaseSelectionExplorer';
import ExecutionPlanPanel from '@/components/test-runs/ExecutionPlanPanel';
import { compileScenarioOutline } from '@/lib/gherkin';

interface Props {
  projectId: number;
  folders: Folder[];
  testCases: TestCase[];
  testSuites: TestSuite[];
  executionMode: 'manual' | 'automated';
  testCaseLoadStatus?: {
    loaded: number;
    total: number;
    complete: boolean;
  };
}

export default function TestRunForm({
  projectId,
  folders,
  testCases,
  testSuites,
  executionMode,
  testCaseLoadStatus,
}: Props) {
  const router = useRouter();
  const branchListId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [outlineSelections, setOutlineSelections] = useState<Record<number, number[]>>({});
  const [automationStep, setAutomationStep] = useState<1 | 2>(1);
  const [scopeType, setScopeType] = useState<'explicit' | 'full'>('explicit');
  const defaultSuiteId = testSuites.find((s) => s.isDefault)?.id;
  const [testSuiteId, setTestSuiteId] = useState<number | undefined>(defaultSuiteId);
  const [branch, setBranch] = useState('main');
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [branchRefreshKey, setBranchRefreshKey] = useState(0);
  const [commit, setCommit] = useState('');
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);
  const [jobPlans, setJobPlans] = useState<ProjectJobPlan[]>([]);
  const [testSuiteWorkflowId, setTestSuiteWorkflowId] = useState<number | undefined>(undefined);
  const [jobPlanId, setJobPlanId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suiteFolderIds = new Set(
    folders.filter((folder) => folder.testSuiteId === testSuiteId).map((folder) => folder.id),
  );
  const suiteTestCases = testCases.filter((tc) => tc.folderId != null && suiteFolderIds.has(tc.folderId));
  const suiteFolders = folders.filter((folder) => folder.testSuiteId === testSuiteId);
  const selectedSuite = testSuites.find((suite) => suite.id === testSuiteId);
  const selectedWorkflow = workflows.find((workflow) => workflow.id === testSuiteWorkflowId);
  const executableScenarioCount = selectedIds.reduce((count, testCaseId) => {
    const testCase = testCases.find((candidate) => candidate.id === testCaseId);
    const rows = testCase ? compileScenarioOutline(testCase.content ?? '') : null;
    return count + (rows?.length ? (outlineSelections[testCaseId]?.length ?? rows.length) : 1);
  }, 0);
  const plansAndWorkflowsHref = `/projects/${projectId}/settings/plans-workflows`;
  const jobPlansHref = `/projects/${projectId}/settings/job-plans`;
  const eligibleJobPlans = useMemo(
    () => jobPlans.filter((plan) => jobPlanAcceptsBranch(plan.document, branch)),
    [jobPlans, branch],
  );
  const tagNameById = useMemo(() => buildTagNameById(testCases.flatMap((testCase) => testCase.tags ?? [])), [testCases]);
  const draftExecutionPlan = useMemo(() => {
    if (jobPlanId == null) return null;
    const plan = jobPlans.find((candidate) => candidate.id === jobPlanId);
    if (!plan || !branch.trim()) return null;
    const selectedTestCaseIds = scopeType === 'full'
      ? suiteTestCases.map((testCase) => testCase.id)
      : selectedIds;
    return buildDraftExecutionPlan({
      document: plan.document,
      planKey: plan.key,
      branch,
      testCases,
      selectedTestCaseIds,
      outlineSelections,
      tagNameById,
    });
  }, [branch, jobPlanId, jobPlans, outlineSelections, scopeType, selectedIds, suiteTestCases, tagNameById, testCases]);
  const draftPlanRoutingIndex = useMemo(
    () => buildPlanRoutingIndex(draftExecutionPlan),
    [draftExecutionPlan],
  );
  const routingSelectionSummary = useMemo(() => {
    if (!draftPlanRoutingIndex?.previewable) return null;
    const cases = scopeType === 'full'
      ? suiteTestCases
      : selectedIds
        .map((id) => testCases.find((candidate) => candidate.id === id))
        .filter((candidate): candidate is TestCase => Boolean(candidate));
    return summarizePlanRoutingSelection(draftPlanRoutingIndex, cases);
  }, [draftPlanRoutingIndex, scopeType, selectedIds, suiteTestCases, testCases]);

  const detailsBlockedReason = (() => {
    if (!name.trim()) return 'Enter a name for this test run.';
    if (!testSuiteId) return 'Select a test suite.';
    if (executionMode !== 'automated') return null;
    if (!testSuiteWorkflowId) {
      return workflows.length === 0
        ? 'This test suite has no GitHub workflow configured. Add one before creating an automated run.'
        : 'Select a workflow.';
    }
    if (!selectedWorkflow?.githubRepoName?.trim()) {
      return 'The selected workflow has no GitHub repository configured.';
    }
    if (!branch.trim()) return 'Enter or select a branch.';
    return null;
  })();

  const selectionBlockedReason =
    scopeType === 'explicit' && selectedIds.length === 0
      ? 'Select at least one test case, or choose the full suite.'
      : null;

  const currentBlockedReason =
    executionMode === 'automated' && automationStep === 2
      ? selectionBlockedReason
      : detailsBlockedReason;

  useEffect(() => {
    const allowedIds = new Set(suiteTestCases.map((tc) => tc.id));
    setSelectedIds((prev) => prev.filter((id) => allowedIds.has(id)));
    setOutlineSelections((prev) => Object.fromEntries(
      Object.entries(prev).filter(([id]) => allowedIds.has(Number(id))),
    ));
  }, [testSuiteId]);

  useEffect(() => {
    async function loadOptions() {
      if (!testSuiteId || executionMode !== 'automated') {
        setWorkflows([]);
        setTestSuiteWorkflowId(undefined);
        return;
      }
      setWorkflows([]);
      setTestSuiteWorkflowId(undefined);
      try {
        const wfRes = await testSuitePlansApi.listWorkflows(projectId, testSuiteId);
        setWorkflows(wfRes.data);
        const defaultWorkflow = wfRes.data.find((w) => w.isDefault) ?? wfRes.data[0];
        setTestSuiteWorkflowId(defaultWorkflow?.id);
      } catch {
        setWorkflows([]);
        setTestSuiteWorkflowId(undefined);
      }
    }
    loadOptions();
  }, [projectId, testSuiteId, executionMode]);

  useEffect(() => {
    if (executionMode !== 'automated') {
      setJobPlans([]);
      setJobPlanId(null);
      return;
    }
    projectJobPlansApi.list(projectId)
      .then((response) => setJobPlans(response.data))
      .catch(() => setJobPlans([]));
  }, [projectId, executionMode]);

  useEffect(() => {
    if (jobPlanId != null && !eligibleJobPlans.some((plan) => plan.id === jobPlanId)) {
      setJobPlanId(null);
    }
  }, [eligibleJobPlans, jobPlanId]);

  useEffect(() => {
    if (!selectedWorkflow) return;
    setBranch(selectedWorkflow.defaultBranch?.trim() || 'main');
  }, [selectedWorkflow?.id, selectedWorkflow?.defaultBranch]);

  useEffect(() => {
    const repoName = selectedWorkflow?.githubRepoName?.trim();
    if (executionMode !== 'automated' || !repoName) {
      setBranches([]);
      setBranchesLoading(false);
      setBranchesError(null);
      return;
    }

    let cancelled = false;
    setBranchesLoading(true);
    setBranchesError(null);
    githubApi.listBranches(projectId, repoName)
      .then((res) => {
        if (!cancelled) setBranches(res.data.map((item) => item.name));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setBranches([]);
        setBranchesError(err instanceof Error ? err.message : 'Failed to load branches from GitHub.');
      })
      .finally(() => {
        if (!cancelled) setBranchesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [projectId, executionMode, selectedWorkflow?.githubRepoName, branchRefreshKey]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (scopeType === 'explicit' && selectedIds.length === 0) {
      setError('Please select at least one test case.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const baseScopeFilter = scopeType === 'full'
        ? {}
        : { testCaseIds: selectedIds };
      const scopeFilter = {
        ...baseScopeFilter,
        integrationProvider: executionMode === 'automated' ? 'github' : undefined,
      };

      const res = await testRunsApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        testCaseIds: scopeType === 'full' ? suiteTestCases.map((tc) => tc.id) : selectedIds,
        outlineSelections: executionMode === 'automated' && scopeType === 'explicit'
          ? Object.entries(outlineSelections)
              .filter(([testCaseId]) => selectedIds.includes(Number(testCaseId)))
              .map(([testCaseId, rowIndexes]) => ({ testCaseId: Number(testCaseId), rowIndexes }))
          : undefined,
        testSuiteId,
        testSuiteWorkflowId: executionMode === 'automated' ? testSuiteWorkflowId : undefined,
        jobPlanId: executionMode === 'automated' ? jobPlanId : undefined,
        executionMode,
        scope: scopeType === 'full' ? 'full' : 'subset',
        scopeFilter,
        branch: executionMode === 'automated' ? branch.trim() || 'master' : undefined,
        commit: executionMode === 'automated' ? commit.trim() || undefined : undefined,
      });
      router.push(`/projects/${projectId}/test-runs/${res.data.id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to create test run.');
      setSaving(false);
    }
  };

  const continueToSelection = () => {
    if (detailsBlockedReason) return;
    setError(null);
    setAutomationStep(2);
  };

  return (
    <form onSubmit={handleSubmit} className="flex max-w-4xl flex-col gap-5">
      {executionMode === 'automated' && (
        <ol className="grid grid-cols-2 overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]" aria-label="Create automated test run progress">
          <li
            className={cn(
              'flex items-center gap-3 px-4 py-3',
              automationStep === 1 && 'bg-[var(--canvas-soft)]',
            )}
            aria-current={automationStep === 1 ? 'step' : undefined}
          >
            <span className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full border text-[var(--caption)] font-semibold',
              automationStep === 1
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                : 'border-[var(--hairline-strong)] text-[var(--muted)]',
            )}>
              1
            </span>
            <span>
              <span className="block text-[var(--body-sm)] font-semibold text-[var(--ink)]">Run details</span>
              <span className="block text-[var(--caption)] text-[var(--muted)]">Setup and integration</span>
            </span>
          </li>
          <li
            className={cn(
              'flex items-center gap-3 border-l border-[var(--hairline)] px-4 py-3',
              automationStep === 2 && 'bg-[var(--canvas-soft)]',
            )}
            aria-current={automationStep === 2 ? 'step' : undefined}
          >
            <span className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full border text-[var(--caption)] font-semibold',
              automationStep === 2
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                : 'border-[var(--hairline-strong)] text-[var(--muted)]',
            )}>
              2
            </span>
            <span>
              <span className="block text-[var(--body-sm)] font-semibold text-[var(--ink)]">Test cases</span>
              <span className="block text-[var(--caption)] text-[var(--muted)]">Choose execution scope</span>
            </span>
          </li>
        </ol>
      )}

      {(executionMode === 'manual' || automationStep === 1) && (
        <>
      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Name <span className="text-[var(--destructive)]">*</span>
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Sprint 12 Regression"
          required
          data-testid="test-run-form-name"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Description
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Optional description…"
          rows={3}
          className="w-full resize-none rounded-[var(--rounded-md)] border border-[var(--border)] bg-transparent px-3 py-2 text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted-foreground)] focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/30"
          data-testid="test-run-form-description"
        />
      </div>

      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Test Suite
        </label>
        <Select
          value={testSuiteId ? String(testSuiteId) : ''}
          onValueChange={(v) => setTestSuiteId(v ? Number(v) : undefined)}
        >
          <SelectTrigger className="w-full h-9 bg-[var(--card)]">
            <SelectValue placeholder="Select test suite…" />
          </SelectTrigger>
          <SelectContent>
            {testSuites.map((suite) => (
              <SelectItem key={suite.id} value={String(suite.id)}>
                {suite.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {executionMode === 'manual' && (
      <div className="space-y-1">
        <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
          Scope
        </label>
        <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="explicit"
              checked={scopeType === 'explicit'}
              onChange={() => setScopeType('explicit')}
            />
            Selected test cases
          </label>
          <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
            <input
              type="radio"
              name="scopeType"
              value="full"
              checked={scopeType === 'full'}
              onChange={() => setScopeType('full')}
            />
            Full suite
          </label>
        </div>
      </div>
      )}

      {executionMode === 'automated' && (
        <>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Workflow
            </label>
            <Select
              value={testSuiteWorkflowId ? String(testSuiteWorkflowId) : ''}
              onValueChange={(v) => setTestSuiteWorkflowId(v ? Number(v) : undefined)}
            >
              <SelectTrigger className="w-full h-9 bg-[var(--card)]">
                <SelectValue placeholder="Select workflow…" />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((workflow) => (
                  <SelectItem key={workflow.id} value={String(workflow.id)}>
                    {workflow.name} ({workflow.workflowFile})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {workflows.length === 0 && (
              <p className="text-[var(--body-sm)] text-[var(--destructive)]">
                No GitHub workflows configured for this test suite.{' '}
                <a href={plansAndWorkflowsHref} className="font-semibold underline">
                  Add one
                </a>{' '}
                to create an automated run.
              </p>
            )}
            <p className="text-[var(--body-sm)] text-[var(--muted-foreground)]">
              Need to update the suite mapping?{' '}
              <a href={plansAndWorkflowsHref} className="font-semibold text-[var(--primary)] hover:underline">
                Configure GitHub workflows
              </a>
              .
            </p>
          </div>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Job plan (optional)
            </label>
            <Select
              value={jobPlanId == null ? 'none' : String(jobPlanId)}
              onValueChange={(value) => setJobPlanId(value === 'none' ? null : Number(value))}
            >
              <SelectTrigger className="w-full h-9 bg-[var(--card)]">
                <SelectValue placeholder="Use repo job_configs file" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Use repo job_configs file</SelectItem>
                {eligibleJobPlans.map((plan) => (
                  <SelectItem key={plan.id} value={String(plan.id)}>
                    {plan.key}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[var(--body-sm)] text-[var(--muted-foreground)]">
              Manage Python runner plans in{' '}
              <a href={jobPlansHref} className="font-semibold text-[var(--primary)] hover:underline">
                Job Plans settings
              </a>
              .
            </p>
            {jobPlanId != null && (
              <p className="text-[var(--body-sm)] text-[var(--muted-foreground)]">
                Selected cases filter the plan; each job routes cases that share its Testsaurus tags.
              </p>
            )}
            <ExecutionPlanPanel
              variant="preview"
              summary={draftExecutionPlan}
              planKey={jobPlanId != null ? jobPlans.find((plan) => plan.id === jobPlanId)?.key ?? null : null}
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
                Branch
              </label>
              {selectedWorkflow?.githubRepoName && (
                <Button
                  type="button"
                  variant="subtle"
                  size="xs"
                  onClick={() => setBranchRefreshKey((current) => current + 1)}
                  disabled={branchesLoading}
                >
                  Refresh branches
                </Button>
              )}
            </div>
            <Input
              list={branchListId}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="Select or enter a branch or tag"
              autoComplete="off"
              disabled={!testSuiteWorkflowId}
              data-testid="test-run-form-branch"
            />
            <datalist id={branchListId}>
              {branches.map((branchName) => (
                <option key={branchName} value={branchName} />
              ))}
            </datalist>
            {branchesLoading && (
              <p className="text-[var(--caption)] text-[var(--muted)]">Loading branches from GitHub…</p>
            )}
            {branchesError && (
              <p className="text-[var(--caption)] text-[var(--destructive)]">
                {branchesError} You can still enter a branch or tag manually, but dispatch requires working GitHub access.
              </p>
            )}
            {selectedWorkflow && !selectedWorkflow.githubRepoName?.trim() && (
              <p className="text-[var(--caption)] text-[var(--destructive)]">
                This workflow has no repository mapping. Configure it before creating the run.
              </p>
            )}
            {!branchesLoading && !branchesError && selectedWorkflow?.githubRepoName && (
              <p className="text-[var(--caption)] text-[var(--muted)]">
                Suggestions from {selectedWorkflow.githubRepoName}. Start typing to filter, or enter a custom branch or tag.
              </p>
            )}
          </div>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Commit SHA for check reporting (optional)
            </label>
            <Input
              value={commit}
              onChange={(e) => setCommit(e.target.value)}
              placeholder="abc123def"
            />
          </div>
        </>
      )}
        </>
      )}

      {executionMode === 'automated' && automationStep === 2 && (
        <div className="flex flex-col gap-5">
          <div>
            <h2 className="text-[var(--display-sm)] font-normal text-[var(--ink)]">Choose execution scope</h2>
            <p className="mt-1 text-[var(--body-sm)] text-[var(--muted)]">
              Select cases from {selectedSuite?.name ?? 'the test suite'} and expand Scenario Outlines to choose individual Examples rows.
            </p>
          </div>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Scope
            </label>
            <div className="flex items-center gap-4 rounded-lg border border-input bg-transparent px-3 py-2 text-sm">
              <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
                <input
                  type="radio"
                  name="scopeType"
                  value="explicit"
                  checked={scopeType === 'explicit'}
                  onChange={() => setScopeType('explicit')}
                />
                Selected test cases
              </label>
              <label className="inline-flex items-center gap-2 text-[var(--foreground)]">
                <input
                  type="radio"
                  name="scopeType"
                  value="full"
                  checked={scopeType === 'full'}
                  onChange={() => setScopeType('full')}
                />
                Full suite ({suiteTestCases.length})
              </label>
            </div>
            {jobPlanId != null && scopeType === 'full' && routingSelectionSummary && (
              <p className="text-xs text-[var(--muted-foreground)]" data-testid="plan-routing-selection-summary">
                {suiteTestCases.length} test case{suiteTestCases.length === 1 ? '' : 's'} · {routingSelectionSummary.willRun} will run · {routingSelectionSummary.notRouted} selected but not routed by this plan
              </p>
            )}
          </div>
        </div>
      )}

      {scopeType === 'explicit' && (executionMode === 'manual' || automationStep === 2) && (
        <div className="space-y-1">
          <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
            Test Cases <span className="text-[var(--destructive)]">*</span>
          </label>
          <TestCaseSelectionExplorer
            projectId={projectId}
            folders={suiteFolders}
            testCases={suiteTestCases}
            selected={selectedIds}
            onChange={setSelectedIds}
            outlineSelections={executionMode === 'automated' ? outlineSelections : undefined}
            onOutlineSelectionsChange={executionMode === 'automated' ? setOutlineSelections : undefined}
            loadStatus={testCaseLoadStatus}
            planRoutingIndex={jobPlanId != null ? draftPlanRoutingIndex : null}
          />
          {executionMode === 'automated' && selectedIds.length > 0 && (
            <p className="text-xs text-[var(--muted-foreground)]" data-testid="test-run-form-selection-summary">
              {selectedIds.length} test case{selectedIds.length === 1 ? '' : 's'} · {executableScenarioCount} executable scenario{executableScenarioCount === 1 ? '' : 's'}
              {routingSelectionSummary && (
                <> · {routingSelectionSummary.willRun} will run · {routingSelectionSummary.notRouted} selected but not routed by this plan</>
              )}
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="text-sm text-[var(--destructive)]">{error}</p>
      )}

      {currentBlockedReason && (
        <p
          className="text-[var(--body-sm)] text-[var(--muted-foreground)]"
          data-testid="test-run-form-blocked-reason"
        >
          {currentBlockedReason}
        </p>
      )}

      <div className="flex flex-wrap gap-3 pt-2">
        {executionMode === 'automated' && automationStep === 1 ? (
          <Button
            type="button"
            variant="cta"
            onClick={continueToSelection}
            disabled={detailsBlockedReason !== null}
            title={detailsBlockedReason ?? undefined}
            data-testid="test-run-form-next"
          >
            Continue to test cases
          </Button>
        ) : (
        <Button
          type="submit"
          variant="cta"
          disabled={saving || currentBlockedReason !== null}
          title={currentBlockedReason ?? undefined}
          data-testid="test-run-form-submit"
        >
          {saving ? 'Creating…' : executionMode === 'automated' && scopeType === 'explicit'
            ? `Create run · ${executableScenarioCount} scenario${executableScenarioCount === 1 ? '' : 's'}`
            : 'Create Test Run'}
        </Button>
        )}
        {executionMode === 'automated' && automationStep === 2 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setError(null);
              setAutomationStep(1);
            }}
            data-testid="test-run-form-back"
          >
            Back
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(`/projects/${projectId}/test-runs`)}
          data-testid="test-run-form-cancel"
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
