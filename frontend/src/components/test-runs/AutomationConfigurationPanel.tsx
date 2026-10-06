'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { FileText, GitBranch, ListChecks, Minus, Plus, Settings2 } from 'lucide-react';
import type {
  Folder,
  TestCase,
  TestRun,
  TestRunAutomationConfiguration,
  TestRunExecution,
} from '@/types';
import { jobPlanAcceptsBranch, buildPlanRoutingIndex, summarizePlanRoutingSelection } from '@/types';
import { buildDraftExecutionPlan, buildTagNameById } from '@/lib/job-plan-preview';
import { tagsApi } from '@/lib/api/tags';
import { ApiError } from '@/lib/api/client';
import { foldersApi } from '@/lib/api/folders';
import { listAllByProject } from '@/lib/api/test-cases';
import { testRunsApi } from '@/lib/api/test-runs';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import Button from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Input } from '@/components/ui/Input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import Spinner from '@/components/ui/Spinner';
import { Textarea } from '@/components/ui/textarea';
import TestCaseSelectionExplorer from '@/components/test-cases/TestCaseSelectionExplorer';
import ExecutionPlanPanel from '@/components/test-runs/ExecutionPlanPanel';

interface Props {
  run: TestRun;
  selectedExecution: TestRunExecution | null;
  onSaved: () => Promise<void>;
  onSuccess: (message: string) => void;
}

function flattenFolders(nodes: Folder[]): Folder[] {
  const result: Folder[] = [];
  const visit = (items: Folder[]) => items.forEach((item) => {
    result.push(item);
    if (item.children?.length) visit(item.children);
  });
  visit(nodes);
  return result;
}

export default function AutomationConfigurationPanel({ run, selectedExecution, onSaved, onSuccess }: Props) {
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const branchListId = useId();
  const [configuration, setConfiguration] = useState<TestRunAutomationConfiguration | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [configuredPreviewCases, setConfiguredPreviewCases] = useState<TestCase[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [branchRefresh, setBranchRefresh] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workflowId, setWorkflowId] = useState<number | null>(null);
  const [jobPlanId, setJobPlanId] = useState<number | null>(null);
  const [branch, setBranch] = useState('');
  const [commit, setCommit] = useState('');
  const [selectedTestCaseIds, setSelectedTestCaseIds] = useState<number[]>([]);
  const [outlineSelections, setOutlineSelections] = useState<Record<number, number[]>>({});
  const [projectTags, setProjectTags] = useState<Array<{ id: number; name: string }>>([]);
  const [testCaseLoadStatus, setTestCaseLoadStatus] = useState({
    loaded: 0,
    total: 0,
    complete: true,
  });

  const selectedWorkflow = configuration?.availableWorkflows.find((workflow) => workflow.id === workflowId) ?? null;
  const draftMembershipChanges = useMemo(() => {
    const originalIds = new Set(configuration?.testCaseIds ?? []);
    const draftIds = new Set(selectedTestCaseIds);
    return {
      added: selectedTestCaseIds.filter((id) => !originalIds.has(id)).length,
      removed: [...originalIds].filter((id) => !draftIds.has(id)).length,
    };
  }, [configuration?.testCaseIds, selectedTestCaseIds]);
  const configuredIds = useMemo(() => new Set(configuration?.testCaseIds ?? []), [configuration?.testCaseIds]);
  const executionIds = useMemo(() => new Set(run.items.map((item) => item.testCaseId)), [run.items]);
  const addedCount = [...configuredIds].filter((id) => !executionIds.has(id)).length;
  const removedCount = [...executionIds].filter((id) => !configuredIds.has(id)).length;
  const workflowDiffers = Boolean(
    selectedExecution?.testSuiteWorkflowId &&
    configuration?.testSuiteWorkflowId !== selectedExecution.testSuiteWorkflowId,
  );
  const branchDiffers = Boolean(selectedExecution?.branch && configuration?.branch !== selectedExecution.branch);
  const commitDiffers = Boolean(configuration && (selectedExecution?.commit ?? null) !== configuration.commit);
  const tagNameById = useMemo(() => buildTagNameById(projectTags), [projectTags]);
  const configuredExecutionPlan = useMemo(() => {
    if (!configuration?.jobPlanId) return null;
    const plan = configuration.availableJobPlans.find((candidate) => candidate.id === configuration.jobPlanId);
    if (!plan || !configuration.branch.trim()) return null;
    return buildDraftExecutionPlan({
      document: plan.document,
      planKey: plan.key,
      branch: configuration.branch,
      testCases: configuredPreviewCases,
      selectedTestCaseIds: configuration.testCaseIds,
      outlineSelections: configuration.outlineSelections,
      tagNameById,
    });
  }, [configuredPreviewCases, configuration, tagNameById]);
  const draftExecutionPlan = useMemo(() => {
    if (jobPlanId == null || !configuration) return null;
    const plan = configuration.availableJobPlans.find((candidate) => candidate.id === jobPlanId);
    if (!plan || !branch.trim()) return null;
    return buildDraftExecutionPlan({
      document: plan.document,
      planKey: plan.key,
      branch,
      testCases,
      selectedTestCaseIds,
      outlineSelections,
      tagNameById,
    });
  }, [branch, configuration, jobPlanId, outlineSelections, selectedTestCaseIds, tagNameById, testCases]);
  const draftPlanRoutingIndex = useMemo(
    () => buildPlanRoutingIndex(draftExecutionPlan),
    [draftExecutionPlan],
  );
  const routingSelectionSummary = useMemo(() => {
    if (!draftPlanRoutingIndex?.previewable) return null;
    return summarizePlanRoutingSelection(
      draftPlanRoutingIndex,
      selectedTestCaseIds
        .map((id) => testCases.find((candidate) => candidate.id === id))
        .filter((candidate): candidate is TestCase => Boolean(candidate)),
    );
  }, [draftPlanRoutingIndex, selectedTestCaseIds, testCases]);
  const loadConfiguration = async () => {
    setLoading(true);
    try {
      const response = await testRunsApi.getAutomationConfiguration(run.id);
      setConfiguration(response.data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfiguration().catch(() => setError('Failed to load the next-execution configuration.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run.id]);

  useEffect(() => {
    tagsApi.listByProject(run.projectId)
      .then((response) => setProjectTags(response.data))
      .catch(() => setProjectTags([]));
  }, [run.projectId]);

  useEffect(() => {
    if (!configuration?.jobPlanId || !configuration.testCaseIds.length) {
      setConfiguredPreviewCases([]);
      return;
    }
    let cancelled = false;
    listAllByProject(run.projectId, { isEmbedded: false })
      .then((response) => {
        if (cancelled) return;
        const selected = new Set(configuration.testCaseIds);
        setConfiguredPreviewCases(response.data.filter((testCase) => selected.has(testCase.id)));
      })
      .catch(() => {
        if (!cancelled) setConfiguredPreviewCases([]);
      });
    return () => {
      cancelled = true;
    };
  }, [configuration?.jobPlanId, configuration?.testCaseIds, configuration?.version, run.projectId]);

  const resetDraft = (next: TestRunAutomationConfiguration) => {
    setName(next.name);
    setDescription(next.description ?? '');
    setWorkflowId(next.testSuiteWorkflowId);
    setJobPlanId(next.jobPlanId ?? null);
    setBranch(next.branch);
    setCommit(next.commit ?? '');
    setSelectedTestCaseIds(next.testCaseIds);
    setOutlineSelections(Object.fromEntries(
      (next.outlineSelections ?? []).map((selection) => [selection.testCaseId, selection.rowIndexes]),
    ));
    setError(null);
    setConflict(false);
  };

  useEffect(() => {
    if (!open || !configuration) return;
    resetDraft(configuration);
    setLoadingOptions(true);
    Promise.all([
      foldersApi.getTree(run.projectId, configuration.testSuiteId),
      listAllByProject(run.projectId, { isEmbedded: false }),
    ])
      .then(([folderResponse, testCaseResponse]) => {
        const flattened = flattenFolders(folderResponse.data);
        const folderIds = new Set(flattened.map((folder) => folder.id));
        setFolders(flattened);
        setTestCases(
          testCaseResponse.data.filter(
            (testCase) => testCase.folderId != null && folderIds.has(testCase.folderId),
          ),
        );
        setTestCaseLoadStatus({
          loaded: testCaseResponse.data.length,
          total: testCaseResponse.total,
          complete: testCaseResponse.complete,
        });
      })
      .catch(() => {
        setError('Failed to load test cases for this suite.');
        setTestCaseLoadStatus({ loaded: 0, total: 0, complete: false });
      })
      .finally(() => setLoadingOptions(false));
  }, [open, configuration, run.projectId]);

  useEffect(() => {
    if (!open || !workflowId) return;
    let cancelled = false;
    setBranchesLoading(true);
    setBranchesError(null);
    testRunsApi.listAutomationConfigurationBranches(run.id, workflowId)
      .then((response) => {
        if (!cancelled) setBranches(response.data.map((item) => item.name));
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setBranches([]);
          setBranchesError(caught instanceof Error ? caught.message : 'Failed to load branches from GitHub.');
        }
      })
      .finally(() => {
        if (!cancelled) setBranchesLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, run.id, workflowId, branchRefresh]);

  useEffect(() => {
    if (!configuration || jobPlanId == null) return;
    const plan = configuration.availableJobPlans.find((candidate) => candidate.id === jobPlanId);
    if (plan && !jobPlanAcceptsBranch(plan.document, branch)) setJobPlanId(null);
  }, [branch, configuration, jobPlanId]);

  const dirty = Boolean(configuration) && (
    name.trim() !== configuration!.name ||
    (description.trim() || null) !== configuration!.description ||
    workflowId !== configuration!.testSuiteWorkflowId ||
    jobPlanId !== (configuration!.jobPlanId ?? null) ||
    branch.trim() !== configuration!.branch ||
    (commit.trim() || null) !== configuration!.commit ||
    selectedTestCaseIds.length !== configuration!.testCaseIds.length ||
    selectedTestCaseIds.some((id) => !configuration!.testCaseIds.includes(id)) ||
    JSON.stringify(Object.entries(outlineSelections).sort(([a], [b]) => Number(a) - Number(b))) !== JSON.stringify(
      (configuration!.outlineSelections ?? [])
        .map((selection) => [String(selection.testCaseId), [...selection.rowIndexes].sort((a, b) => a - b)] as const)
        .sort(([a], [b]) => Number(a) - Number(b)),
    )
  );
  const validationError = !name.trim()
    ? 'Name is required.'
    : !workflowId
      ? 'Workflow is required.'
      : !branch.trim()
        ? 'Branch or tag is required.'
        : selectedTestCaseIds.length === 0
          ? 'Select at least one test case.'
          : null;

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && dirty && !window.confirm('Discard unsaved automation configuration changes?')) return;
    setOpen(nextOpen);
  };

  const handleWorkflowChange = (value: string) => {
    const nextId = Number(value);
    setWorkflowId(nextId);
    const workflow = configuration?.availableWorkflows.find((item) => item.id === nextId);
    setBranch(workflow?.defaultBranch?.trim() || 'main');
  };

  const handleSave = async () => {
    if (!configuration || !workflowId || validationError) return;
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const response = await testRunsApi.updateAutomationConfiguration(run.id, {
        expectedVersion: configuration.version,
        name: name.trim(),
        description: description.trim() || null,
        testSuiteWorkflowId: workflowId,
        jobPlanId,
        branch: branch.trim(),
        commit: commit.trim() || null,
        testCaseIds: selectedTestCaseIds,
        outlineSelections: Object.entries(outlineSelections)
          .filter(([testCaseId]) => selectedTestCaseIds.includes(Number(testCaseId)))
          .map(([testCaseId, rowIndexes]) => ({ testCaseId: Number(testCaseId), rowIndexes })),
      });
      setConfiguration(response.data);
      resetDraft(response.data);
      await onSaved();
      setOpen(false);
      onSuccess('Next-execution configuration saved. Existing build history was not changed.');
    } catch (caught: unknown) {
      if (caught instanceof ApiError && caught.status === 409) setConflict(true);
      setError(caught instanceof Error ? caught.message : 'Failed to save automation configuration.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="flex min-h-20 items-center justify-center"><Spinner /></div>;
  }
  if (!configuration) {
    return <Alert variant="destructive"><AlertTitle>Configuration unavailable</AlertTitle><AlertDescription>{error ?? 'This automated run has no configuration.'}</AlertDescription></Alert>;
  }

  return (
    <>
      <section className="flex flex-col gap-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4" data-testid="automation-configuration-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Next execution</h2>
            <p className="text-sm text-[var(--muted-foreground)]">These settings are copied into the next new build. Existing executions remain unchanged.</p>
          </div>
          {canEdit && <Button type="button" variant="outline" size="xs" onClick={() => setOpen(true)}><Settings2 data-icon="inline-start" />Edit settings</Button>}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div><dt className="text-xs text-[var(--muted-foreground)]">Suite</dt><dd className="text-[var(--foreground)]">{configuration.testSuiteName}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Workflow</dt><dd className="text-[var(--foreground)]">{configuration.workflow?.name ?? 'Not configured'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Job plan</dt><dd className="text-[var(--foreground)]">{configuration.availableJobPlans.find((plan) => plan.id === configuration.jobPlanId)?.key ?? 'Repo job_configs file'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Branch or tag</dt><dd className="font-mono text-xs text-[var(--foreground)]">{configuration.branch}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Repository</dt><dd className="text-[var(--foreground)]">{configuration.workflow?.githubRepoName ?? 'Not configured'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Commit</dt><dd className="font-mono text-xs text-[var(--foreground)]">{configuration.commit ?? 'Branch or tag head'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Configured test cases</dt><dd className="text-[var(--foreground)]">{configuration.testCaseCount}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Executable scenarios</dt><dd className="text-[var(--foreground)]">{configuration.executableScenarioCount ?? configuration.testCaseCount}</dd></div>
        </dl>
        <ExecutionPlanPanel
          variant="preview"
          summary={configuredExecutionPlan}
          planKey={configuration.jobPlanId != null ? configuration.availableJobPlans.find((plan) => plan.id === configuration.jobPlanId)?.key ?? null : null}
        />
        {selectedExecution && (workflowDiffers || branchDiffers || commitDiffers || addedCount > 0 || removedCount > 0) && (
          <p className="rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
            This configuration differs from Execution #{selectedExecution?.executionIndex ?? ''}:
            {workflowDiffers ? ' workflow changed;' : ''}{branchDiffers ? ' branch changed;' : ''}{commitDiffers ? ' commit changed;' : ''}
            {addedCount > 0 ? ` ${addedCount} case${addedCount === 1 ? '' : 's'} added;` : ''}
            {removedCount > 0 ? ` ${removedCount} case${removedCount === 1 ? '' : 's'} removed.` : ''}
          </p>
        )}
      </section>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader className="-mx-4 -mt-4 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-4 pr-12">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[var(--rounded-md)] bg-[var(--accent)] text-[var(--on-primary)]" aria-hidden="true">
                <Settings2 className="size-5" />
              </span>
              <div className="flex flex-col gap-1">
                <span className="text-[var(--caption-uppercase)] font-semibold uppercase tracking-[0.08em] text-[var(--accent)]">Automated test run</span>
                <DialogTitle className="text-[var(--title-md)] font-semibold">Edit next execution settings</DialogTitle>
                <DialogDescription>Configure what the next GitHub workflow dispatch will run.</DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <Alert className="border-[var(--accent)]/30 bg-[var(--accent)]/5">
            <AlertTitle>Future configuration</AlertTitle>
            <AlertDescription>A new dispatch uses these settings. Rerunning an existing execution continues to use that execution&apos;s original snapshot.</AlertDescription>
          </Alert>
          <FieldGroup>
            <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4" aria-labelledby="automation-run-details-heading">
              <div className="mb-4 flex items-start gap-3 border-b border-[var(--hairline)] pb-3">
                <FileText className="mt-0.5 size-4 text-[var(--accent)]" aria-hidden="true" />
                <div>
                  <h3 id="automation-run-details-heading" className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">Run details</h3>
                  <p className="text-sm text-[var(--muted-foreground)]">Identify this run and confirm its fixed test suite.</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field data-invalid={!name.trim()}>
                  <FieldLabel htmlFor="automation-config-name">Name</FieldLabel>
                  <Input id="automation-config-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={!name.trim()} />
                  {!name.trim() && <FieldError>Name is required.</FieldError>}
                </Field>
                <Field data-disabled>
                  <FieldLabel htmlFor="automation-config-suite">Test suite</FieldLabel>
                  <Input id="automation-config-suite" value={configuration.testSuiteName} disabled />
                  <FieldDescription>The suite stays fixed; selected cases within it can change.</FieldDescription>
                </Field>
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="automation-config-description">Description</FieldLabel>
                  <Textarea id="automation-config-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
                </Field>
              </div>
            </section>

            <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4" aria-labelledby="automation-github-heading">
              <div className="mb-4 flex items-start gap-3 border-b border-[var(--hairline)] pb-3">
                <GitBranch className="mt-0.5 size-4 text-[var(--accent)]" aria-hidden="true" />
                <div>
                  <h3 id="automation-github-heading" className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">GitHub execution</h3>
                  <p className="text-sm text-[var(--muted-foreground)]">Choose the workflow source used by the next dispatch.</p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <Field data-invalid={!workflowId}>
                  <FieldLabel>Workflow</FieldLabel>
                  <Select value={workflowId ? String(workflowId) : ''} onValueChange={handleWorkflowChange}>
                    <SelectTrigger aria-invalid={!workflowId}><SelectValue placeholder="Select workflow" /></SelectTrigger>
                    <SelectContent><SelectGroup>{configuration.availableWorkflows.map((workflow) => <SelectItem key={workflow.id} value={String(workflow.id)}>{workflow.name} ({workflow.workflowFile})</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>Job plan</FieldLabel>
                  <Select
                    value={jobPlanId == null ? 'none' : String(jobPlanId)}
                    onValueChange={(value) => setJobPlanId(value === 'none' ? null : Number(value))}
                  >
                    <SelectTrigger><SelectValue placeholder="Use repo job_configs file" /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="none">Use repo job_configs file</SelectItem>
                        {configuration.availableJobPlans.filter((plan) => jobPlanAcceptsBranch(plan.document, branch)).map((plan) => (
                          <SelectItem key={plan.id} value={String(plan.id)}>{plan.key}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Optional. Only plans for this branch, or plans that include master, are listed. When set, Testsaurus sends this plan YAML on dispatch. Selected cases still filter the run; each job routes by Testsaurus tag intersection.
                  </FieldDescription>
                </Field>
                <Field data-invalid={!branch.trim()}>
                  <div className="flex items-center justify-between gap-2"><FieldLabel htmlFor="automation-config-branch">Branch or tag</FieldLabel><Button type="button" variant="ghost" size="xs" disabled={branchesLoading || !workflowId} onClick={() => setBranchRefresh((value) => value + 1)}>Refresh branches</Button></div>
                  <Input id="automation-config-branch" list={branchListId} value={branch} onChange={(event) => setBranch(event.target.value)} placeholder="Select or enter a branch or tag" aria-invalid={!branch.trim()} />
                  <datalist id={branchListId}>{branches.map((branchName) => <option key={branchName} value={branchName} />)}</datalist>
                  {branchesLoading && <FieldDescription>Loading branches from GitHub…</FieldDescription>}
                  {branchesError && <FieldDescription>{branchesError} Manual branch or tag entry is still available.</FieldDescription>}
                  {!branchesLoading && !branchesError && selectedWorkflow?.githubRepoName && <FieldDescription>Suggestions from {selectedWorkflow.githubRepoName}; custom branch and tag names are allowed.</FieldDescription>}
                </Field>
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="automation-config-commit">Commit SHA for check reporting (optional)</FieldLabel>
                  <Input id="automation-config-commit" value={commit} onChange={(event) => setCommit(event.target.value)} placeholder="Leave blank to skip GitHub check reporting" />
                </Field>
              </div>
            </section>
            <ExecutionPlanPanel
              variant="preview"
              summary={draftExecutionPlan}
              planKey={jobPlanId != null ? configuration.availableJobPlans.find((plan) => plan.id === jobPlanId)?.key ?? null : null}
            />
            <Field
              data-invalid={selectedTestCaseIds.length === 0}
              className="rounded-[var(--rounded-lg)] border border-[var(--hairline-strong)] bg-[var(--canvas-soft)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] pb-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-[var(--rounded-md)] bg-[var(--surface-card)] text-[var(--ink)]" aria-hidden="true">
                    <ListChecks className="size-4" />
                  </span>
                  <div className="flex flex-col gap-1">
                    <FieldLabel className="text-[var(--title-sm)]">Test cases for next execution</FieldLabel>
                    <FieldDescription>
                      Check a case to add it, or uncheck a selected case to remove it from future dispatches.
                    </FieldDescription>
                  </div>
                </div>
                <span className="rounded-full border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-1 text-xs font-semibold text-[var(--ink)]">
                  {selectedTestCaseIds.length} selected
                </span>
              </div>

              <div
                className="grid gap-2 sm:grid-cols-3"
                aria-live="polite"
                aria-label="Pending test case changes"
                data-testid="automation-test-case-change-summary"
              >
                <div className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                  <Plus className="size-4 text-[var(--success-ink)]" aria-hidden="true" />
                  <span className="text-xs text-[var(--muted-foreground)]">Added</span>
                  <strong className="ml-auto font-semibold text-[var(--success-ink)]">{draftMembershipChanges.added}</strong>
                </div>
                <div className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                  <Minus className="size-4 text-[var(--destructive)]" aria-hidden="true" />
                  <span className="text-xs text-[var(--muted-foreground)]">Removed</span>
                  <strong className="ml-auto font-semibold text-[var(--destructive)]">{draftMembershipChanges.removed}</strong>
                </div>
                <div className="flex items-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2">
                  <ListChecks className="size-4 text-[var(--ink)]" aria-hidden="true" />
                  <span className="text-xs text-[var(--muted-foreground)]">Final total</span>
                  <strong className="ml-auto font-semibold text-[var(--ink)]">{selectedTestCaseIds.length}</strong>
                </div>
              </div>

              {loadingOptions ? (
                <div className="flex min-h-32 items-center justify-center"><Spinner /></div>
              ) : (
                <TestCaseSelectionExplorer
                  projectId={run.projectId}
                  folders={folders}
                  testCases={testCases}
                  selected={selectedTestCaseIds}
                  onChange={setSelectedTestCaseIds}
                  outlineSelections={outlineSelections}
                  onOutlineSelectionsChange={setOutlineSelections}
                  showOutlineRows
                  loadStatus={{
                    loading: loadingOptions,
                    ...testCaseLoadStatus,
                  }}
                  planRoutingIndex={jobPlanId != null ? draftPlanRoutingIndex : null}
                />
              )}
              {routingSelectionSummary && (
                <p className="text-xs text-[var(--muted-foreground)]" data-testid="plan-routing-selection-summary">
                  {routingSelectionSummary.selected} selected · {routingSelectionSummary.willRun} will run · {routingSelectionSummary.notRouted} selected but not routed by this plan
                </p>
              )}
              <FieldDescription>
                Expand a Scenario Outline to include only the Examples rows needed. These changes affect the next dispatch only; existing executions are not changed.
              </FieldDescription>
              {selectedTestCaseIds.length === 0 && <FieldError>Select at least one test case.</FieldError>}
            </Field>
          </FieldGroup>
          {error && <Alert variant="destructive"><AlertTitle>{conflict ? 'Configuration changed' : 'Unable to save'}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          {conflict && <Button type="button" variant="outline" onClick={() => loadConfiguration().then(() => setConflict(false))}>Reload latest settings</Button>}
          <DialogFooter className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)]">
            <Button type="button" variant="outline" className="bg-[var(--surface-card)]" onClick={() => handleOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="button" variant="cta" onClick={handleSave} disabled={saving || !dirty || Boolean(validationError) || loadingOptions}>{saving && <Spinner data-icon="inline-start" />}Save next execution</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
