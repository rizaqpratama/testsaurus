'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { testRunsApi } from '@/lib/api/test-runs';
import { testSuitePlansApi } from '@/lib/api/test-suite-plans';
import { foldersApi } from '@/lib/api/folders';
import { listAllByProject, testCasesApi } from '@/lib/api/test-cases';
import { githubApi } from '@/lib/api/github';
import type { ExecutionLayout, Folder, TestCase, TestSuite, TestSuiteWorkflow } from '@/types';
import { buildDefaultExecutionLayout, DEFAULT_GITHUB_BRANCH } from '@/types';
import { validateLayoutAgainstCaseSelection } from '@/lib/execution-layout-selection';
import { buildDraftExecutionPlanFromLayout } from '@/lib/job-plan-preview';
import { cn } from '@/lib/cn';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/Field';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import TestCaseSelectionExplorer from '@/components/test-cases/TestCaseSelectionExplorer';
import ExecutionPlanPanel from '@/components/test-runs/ExecutionPlanPanel';
import ExecutionLayoutEditor from '@/components/test-runs/ExecutionLayoutEditor';
import { compileScenarioOutline } from '@/lib/gherkin';

interface Props {
  projectId: number;
  folders: Folder[];
  folderCounts?: Record<number, number>;
  testCases?: TestCase[];
  testSuites: TestSuite[];
  executionMode: 'manual' | 'automated';
}

export default function TestRunForm({
  projectId,
  folders,
  folderCounts = {},
  testCases: initialTestCases = [],
  testSuites,
  executionMode,
}: Props) {
  const router = useRouter();
  const branchListId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [fullSuiteCaseIds, setFullSuiteCaseIds] = useState<number[]>([]);
  const [fullSuiteResolved, setFullSuiteResolved] = useState(false);
  const [testCases, setTestCases] = useState<TestCase[]>(initialTestCases);
  const [outlineSelections, setOutlineSelections] = useState<Record<number, number[]>>({});
  const [automationStep, setAutomationStep] = useState<1 | 2 | 3>(1);
  const [scopeType, setScopeType] = useState<'explicit' | 'full'>('explicit');
  const defaultSuiteId = testSuites.find((s) => s.isDefault)?.id;
  const [testSuiteId, setTestSuiteId] = useState<number | undefined>(defaultSuiteId);
  const [branch, setBranch] = useState(DEFAULT_GITHUB_BRANCH);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [branchRefreshKey, setBranchRefreshKey] = useState(0);
  const [commit, setCommit] = useState('');
  const [repairAgentEnabled, setRepairAgentEnabled] = useState(false);
  const [workflows, setWorkflows] = useState<TestSuiteWorkflow[]>([]);
  const [testSuiteWorkflowId, setTestSuiteWorkflowId] = useState<number | undefined>(undefined);
  const [executionLayout, setExecutionLayout] = useState<ExecutionLayout | null>(null);
  const [layoutValidationVisible, setLayoutValidationVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suiteFolders = useMemo(
    () => folders.filter((folder) => folder.testSuiteId === testSuiteId),
    [folders, testSuiteId],
  );
  const suiteFolderIds = useMemo(() => new Set(suiteFolders.map((folder) => folder.id)), [suiteFolders]);
  const suiteTestCaseCount = suiteFolders.reduce((total, folder) => total + (folderCounts[folder.id] ?? 0), 0);
  const selectedSuite = testSuites.find((suite) => suite.id === testSuiteId);
  const selectedWorkflow = workflows.find((workflow) => workflow.id === testSuiteWorkflowId);
  const selectedCaseIds = scopeType === 'full' ? fullSuiteCaseIds : selectedIds;
  const executableScenarioCount = selectedCaseIds.reduce((count, testCaseId) => {
    const testCase = testCases.find((candidate) => candidate.id === testCaseId);
    const rows = testCase ? compileScenarioOutline(testCase.content ?? '') : null;
    return count + (rows?.length ? (outlineSelections[testCaseId]?.length ?? rows.length) : 1);
  }, 0);
  const plansAndWorkflowsHref = `/projects/${projectId}/settings/plans-workflows`;
  const draftExecutionPlan = useMemo(() => {
    if (!executionLayout || !branch.trim()) return null;
    return buildDraftExecutionPlanFromLayout({
      layout: executionLayout,
      branch,
      testCases,
      selectedTestCaseIds: selectedCaseIds,
      outlineSelections,
    });
  }, [branch, executionLayout, outlineSelections, selectedCaseIds, testCases]);
  const layoutValidationIssues = useMemo(() => {
    if (!executionLayout || !selectedCaseIds.length) return [];
    return validateLayoutAgainstCaseSelection({
      layout: executionLayout,
      testCases,
      selectedTestCaseIds: selectedCaseIds,
      outlineSelections,
    });
  }, [executionLayout, outlineSelections, selectedCaseIds, testCases]);

  const selectionStepBlockedReason = (() => {
    if (!testSuiteId) return 'Select a test suite.';
    if (scopeType === 'explicit' && selectedIds.length === 0) {
      return 'Select at least one test case, or choose the full suite.';
    }
    return null;
  })();

  const integrationBlockedReason = (() => {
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

  const detailsStepBlockedReason = (() => {
    if (!name.trim()) return 'Enter a name for this test run.';
    if (!testSuiteId) return 'Select a test suite.';
    return integrationBlockedReason;
  })();

  const detailsBlockedReason = (() => {
    if (!name.trim()) return 'Enter a name for this test run.';
    if (!testSuiteId) return 'Select a test suite.';
    return integrationBlockedReason;
  })();

  const selectionBlockedReason = selectionStepBlockedReason;

  const layoutBlockedReason = !executionLayout
    ? 'Configure phases and job groups before creating this run.'
    : layoutValidationIssues.length
      ? layoutValidationVisible
        ? 'Fix the phase and job group issues above before creating this run.'
        : 'Assign all executable scenarios to jobs and fill required job fields before creating this run.'
      : null;

  const currentBlockedReason = (() => {
    if (executionMode !== 'automated') return detailsBlockedReason;
    if (automationStep === 1) return detailsStepBlockedReason;
    if (automationStep === 2) return selectionStepBlockedReason;
    return layoutBlockedReason;
  })();

  useEffect(() => {
    setSelectedIds([]);
    setFullSuiteCaseIds([]);
    setFullSuiteResolved(false);
    setOutlineSelections({});
    setTestCases(initialTestCases.filter((testCase) =>
      testCase.folderId != null && folders.some((folder) => folder.id === testCase.folderId && folder.testSuiteId === testSuiteId),
    ));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [testSuiteId]);

  const mergeLoadedCases = useCallback((cases: TestCase[]) => {
    if (!cases.length) return;
    setTestCases((current) => {
      const byId = new Map(current.map((testCase) => [testCase.id, testCase]));
      if (cases.every((testCase) => byId.get(testCase.id) === testCase)) return current;
      cases.forEach((testCase) => byId.set(testCase.id, testCase));
      return [...byId.values()];
    });
  }, []);

  const fetchCaseDetails = async (ids: number[]): Promise<TestCase[]> => {
    const existing = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const missing = ids.filter((id) => !existing.has(id));
    const fetched = await Promise.all(missing.map((id) => testCasesApi.get(id).then((response) => response.data)));
    fetched.forEach((testCase) => existing.set(testCase.id, testCase));
    const resolved = ids.flatMap((id) => existing.has(id) ? [existing.get(id)!] : []);
    mergeLoadedCases(resolved);
    return resolved;
  };

  const fetchFullSuiteCaseDetails = async (): Promise<TestCase[]> => {
    const response = await listAllByProject(projectId, { isEmbedded: false });
    if (!response.complete) throw new Error('Could not load the complete suite membership. Try again.');
    const selected = response.data.filter((testCase) =>
      testCase.folderId != null && suiteFolderIds.has(testCase.folderId),
    );
    mergeLoadedCases(selected);
    setFullSuiteCaseIds(selected.map((testCase) => testCase.id));
    setFullSuiteResolved(true);
    return selected;
  };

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
    if (executionMode !== 'automated') return;
    if (!selectedWorkflow) return;
    setBranch(selectedWorkflow.defaultBranch?.trim() || DEFAULT_GITHUB_BRANCH);
  }, [selectedWorkflow?.id, selectedWorkflow?.defaultBranch, executionMode]);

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

  const handleCreate = async () => {
    if (executionMode === 'automated' && automationStep !== 3) return;
    if (executionMode === 'automated' && layoutValidationIssues.length) {
      setLayoutValidationVisible(true);
      return;
    }
    if (!name.trim()) return;
    if (scopeType === 'explicit' && selectedIds.length === 0) {
      setError('Please select at least one test case.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let submitCaseIds = selectedIds;
      if (scopeType === 'full') {
        const fullSuiteCases = fullSuiteResolved ? null : await fetchFullSuiteCaseDetails();
        submitCaseIds = fullSuiteCases?.map((testCase) => testCase.id) ?? fullSuiteCaseIds;
      }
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
        testCaseIds: submitCaseIds,
        outlineSelections: executionMode === 'automated' && scopeType === 'explicit'
          ? Object.entries(outlineSelections)
              .filter(([testCaseId]) => selectedIds.includes(Number(testCaseId)))
              .map(([testCaseId, rowIndexes]) => ({ testCaseId: Number(testCaseId), rowIndexes }))
          : undefined,
        testSuiteId,
        testSuiteWorkflowId: executionMode === 'automated' ? testSuiteWorkflowId : undefined,
        executionLayout: executionMode === 'automated' ? executionLayout ?? undefined : undefined,
        executionMode,
        repairAgentEnabled: executionMode === 'automated' && repairAgentEnabled,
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (executionMode === 'automated') {
      if (automationStep === 1 && !detailsStepBlockedReason) continueToCases();
      else if (automationStep === 2 && !selectionStepBlockedReason) continueToLayout();
      return;
    }
    void handleCreate();
  };

  const advanceAutomationStep = (step: 2 | 3) => {
    setError(null);
    // Defer so the Continue click finishes before the primary CTA swaps to Create run.
    window.setTimeout(() => setAutomationStep(step), 0);
  };

  const continueToCases = () => {
    if (detailsStepBlockedReason) return;
    advanceAutomationStep(2);
  };

  const continueToLayout = async () => {
    if (selectionStepBlockedReason) return;
    setSaving(true);
    setError(null);
    try {
      if (scopeType === 'full') {
        await fetchFullSuiteCaseDetails();
      } else {
        await fetchCaseDetails(selectedIds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load selected test cases.');
      setSaving(false);
      return;
    }
    setSaving(false);
    if (!executionLayout) {
      setExecutionLayout(buildDefaultExecutionLayout(String(projectId), 'api', 'run-plan'));
    }
    setLayoutValidationVisible(false);
    advanceAutomationStep(3);
  };

  return (
    <form onSubmit={handleSubmit} className="flex max-w-4xl flex-col gap-5" data-testid="test-run-form">
      {executionMode === 'automated' && (
        <ol className="grid grid-cols-3 overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]" aria-label="Create automated test run progress">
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
                : automationStep > 1
                  ? 'border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--ink)]'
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
                : automationStep > 2
                  ? 'border-[var(--hairline-strong)] bg-[var(--canvas-soft)] text-[var(--ink)]'
                  : 'border-[var(--hairline-strong)] text-[var(--muted)]',
            )}>
              2
            </span>
            <span>
              <span className="block text-[var(--body-sm)] font-semibold text-[var(--ink)]">Test cases</span>
              <span className="block text-[var(--caption)] text-[var(--muted)]">Choose execution scope</span>
            </span>
          </li>
          <li
            className={cn(
              'flex items-center gap-3 border-l border-[var(--hairline)] px-4 py-3',
              automationStep === 3 && 'bg-[var(--canvas-soft)]',
            )}
            aria-current={automationStep === 3 ? 'step' : undefined}
          >
            <span className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-full border text-[var(--caption)] font-semibold',
              automationStep === 3
                ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                : 'border-[var(--hairline-strong)] text-[var(--muted)]',
            )}>
              3
            </span>
            <span>
              <span className="block text-[var(--body-sm)] font-semibold text-[var(--ink)]">Phases &amp; job groups</span>
              <span className="block text-[var(--caption)] text-[var(--muted)]">Design run phases and CI jobs</span>
            </span>
          </li>
        </ol>
      )}

      {executionMode === 'manual' && (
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
        </>
      )}

      {executionMode === 'automated' && automationStep === 1 && (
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
              <SelectTrigger aria-label="Test Suite" className="w-full h-9 bg-[var(--card)]">
                <SelectValue placeholder="Select test suite…" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {testSuites.map((suite) => (
                    <SelectItem key={suite.id} value={String(suite.id)}>
                      {suite.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <label className="block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              Workflow
            </label>
            <Select
              value={testSuiteWorkflowId ? String(testSuiteWorkflowId) : ''}
              onValueChange={(v) => setTestSuiteWorkflowId(v ? Number(v) : undefined)}
            >
              <SelectTrigger aria-label="Workflow" className="w-full h-9 bg-[var(--card)]">
                <SelectValue placeholder="Select workflow…" />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {workflows.map((workflow) => (
                    <SelectItem key={workflow.id} value={String(workflow.id)}>
                      {workflow.name} ({workflow.workflowFile})
                    </SelectItem>
                  ))}
                </SelectGroup>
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

      {executionMode === 'automated' && automationStep === 1 && (
        <Field orientation="horizontal">
          <input id="create-run-repair-agent" type="checkbox" checked={repairAgentEnabled} onChange={(event) => setRepairAgentEnabled(event.target.checked)} disabled={saving} className="size-4 accent-[var(--primary)]" />
          <FieldContent><FieldLabel htmlFor="create-run-repair-agent">Enable repair agent</FieldLabel><FieldDescription>Allow repair agent jobs for failed executions of this run. Off by default. Uses the selected workflow repository and the project’s repair settings.</FieldDescription></FieldContent>
        </Field>
      )}

      {executionMode === 'automated' && automationStep === 2 && (
        <div className="flex flex-col gap-5">
          <div>
            <h2 className="text-[var(--display-sm)] font-normal text-[var(--ink)]">Choose execution scope</h2>
            <p className="mt-1 text-[var(--body-sm)] text-[var(--muted)]">
              Select cases from {selectedSuite?.name ?? 'the test suite'} for this automated run.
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
                Full suite ({suiteTestCaseCount})
              </label>
            </div>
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
            counts={folderCounts}
            selected={selectedIds}
            knownTestCases={testCases}
            onChange={setSelectedIds}
            onLoadedCasesChange={mergeLoadedCases}
            outlineSelections={executionMode === 'automated' ? outlineSelections : undefined}
            onOutlineSelectionsChange={executionMode === 'automated' ? setOutlineSelections : undefined}
          />
        </div>
      )}

      {executionMode === 'automated' && automationStep === 2 && (selectedIds.length > 0 || scopeType === 'full') && (
        <p className="text-xs text-[var(--muted-foreground)]" data-testid="test-run-form-selection-summary">
          {scopeType === 'full' ? suiteTestCaseCount : selectedIds.length} test case{(scopeType === 'full' ? suiteTestCaseCount : selectedIds.length) === 1 ? '' : 's'}
          {scopeType === 'full' && fullSuiteCaseIds.length === 0
            ? ''
            : ` · ${executableScenarioCount} executable scenario${executableScenarioCount === 1 ? '' : 's'}`}
        </p>
      )}

      {executionMode === 'automated' && automationStep === 3 && (
        <div className="flex flex-col gap-5">
          <div>
            <h2 className="text-[var(--display-sm)] font-normal text-[var(--ink)]">Phase &amp; job group designer</h2>
            <p className="mt-1 text-[var(--body-sm)] text-[var(--muted)]">
              Assign selected cases to phased jobs for this GitHub build.
            </p>
          </div>
          <p
            className="rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
            data-testid="test-run-form-layout-context"
          >
            {selectedCaseIds.length} test case{selectedCaseIds.length === 1 ? '' : 's'}
            {' · '}
            {executableScenarioCount} executable scenario{executableScenarioCount === 1 ? '' : 's'}
            {' · '}
            branch <span className="font-mono">{branch.trim() || DEFAULT_GITHUB_BRANCH}</span>
          </p>
          {executionLayout && (
            <ExecutionLayoutEditor
              projectId={projectId}
              layout={executionLayout}
              onChange={(next) => {
                setExecutionLayout(next);
                setLayoutValidationVisible(true);
              }}
              onInteract={() => setLayoutValidationVisible(true)}
              folders={suiteFolders}
              testCases={testCases}
              selectedTestCaseIds={selectedCaseIds}
              outlineSelections={outlineSelections}
              showIntro={false}
              showValidation={layoutValidationVisible}
              githubRepoName={selectedWorkflow?.githubRepoName}
              branch={branch}
            />
          )}
          <ExecutionPlanPanel
            variant="preview"
            summary={draftExecutionPlan}
            planKey={executionLayout?.planKey ?? null}
          />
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
            onClick={(event) => {
              event.preventDefault();
              continueToCases();
            }}
            disabled={detailsStepBlockedReason !== null}
            title={detailsStepBlockedReason ?? undefined}
            data-testid="test-run-form-next"
          >
            Continue to test cases
          </Button>
        ) : executionMode === 'automated' && automationStep === 2 ? (
          <Button
            type="button"
            variant="cta"
            onClick={(event) => {
              event.preventDefault();
              continueToLayout();
            }}
            disabled={selectionStepBlockedReason !== null}
            title={selectionStepBlockedReason ?? undefined}
            data-testid="test-run-form-next-layout"
          >
            Continue to phases &amp; job groups
          </Button>
        ) : executionMode === 'automated' && automationStep === 3 ? (
        <Button
          type="button"
          variant="cta"
          onClick={() => void handleCreate()}
          disabled={saving || layoutBlockedReason !== null}
          title={currentBlockedReason ?? undefined}
          data-testid="test-run-form-submit"
        >
          {saving ? 'Creating…' : scopeType === 'explicit'
            ? `Create run · ${executableScenarioCount} scenario${executableScenarioCount === 1 ? '' : 's'}`
            : 'Create Test Run'}
        </Button>
        ) : (
        <Button
          type="submit"
          variant="cta"
          disabled={saving || currentBlockedReason !== null}
          title={currentBlockedReason ?? undefined}
          data-testid="test-run-form-submit"
        >
          {saving ? 'Creating…' : 'Create Test Run'}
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
        {executionMode === 'automated' && automationStep === 3 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setError(null);
              setAutomationStep(2);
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
