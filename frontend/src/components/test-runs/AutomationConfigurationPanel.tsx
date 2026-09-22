'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import type {
  Folder,
  TestCase,
  TestRun,
  TestRunAutomationConfiguration,
  TestRunExecution,
} from '@/types';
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
import TestCaseSelector from './TestCaseSelector';
import { compileScenarioOutline } from '@/lib/gherkin';
import type { TestRunItem } from '@/types';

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

function rawContent(item: TestRunItem): string {
  const value = item.snapshotSteps;
  return typeof value === 'object' && value && typeof (value as { rawContent?: unknown }).rawContent === 'string'
    ? (value as { rawContent: string }).rawContent
    : typeof value === 'string' ? value : '';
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
  const [branches, setBranches] = useState<string[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState<string | null>(null);
  const [branchRefresh, setBranchRefresh] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workflowId, setWorkflowId] = useState<number | null>(null);
  const [branch, setBranch] = useState('');
  const [commit, setCommit] = useState('');
  const [selectedTestCaseIds, setSelectedTestCaseIds] = useState<number[]>([]);
  const [testCaseLoadStatus, setTestCaseLoadStatus] = useState({
    loaded: 0,
    total: 0,
    complete: true,
  });

  const selectedWorkflow = configuration?.availableWorkflows.find((workflow) => workflow.id === workflowId) ?? null;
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
  const draftExecution = Boolean(
    selectedExecution &&
    (selectedExecution.status === 'created' || selectedExecution.status === 'not_started') &&
    !selectedExecution.startedAt &&
    !selectedExecution.githubRunId,
  );
  const outlineParents = useMemo(() => run.items.filter((item) =>
    item.parentOutlineId == null && item.outlineIdx == null && /^\s*Scenario Outline\s*:/im.test(rawContent(item)),
  ), [run.items]);
  const [rowSaving, setRowSaving] = useState<string | null>(null);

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

  const resetDraft = (next: TestRunAutomationConfiguration) => {
    setName(next.name);
    setDescription(next.description ?? '');
    setWorkflowId(next.testSuiteWorkflowId);
    setBranch(next.branch);
    setCommit(next.commit ?? '');
    setSelectedTestCaseIds(next.testCaseIds);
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

  const dirty = Boolean(configuration) && (
    name.trim() !== configuration!.name ||
    (description.trim() || null) !== configuration!.description ||
    workflowId !== configuration!.testSuiteWorkflowId ||
    branch.trim() !== configuration!.branch ||
    (commit.trim() || null) !== configuration!.commit ||
    selectedTestCaseIds.length !== configuration!.testCaseIds.length ||
    selectedTestCaseIds.some((id) => !configuration!.testCaseIds.includes(id))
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
        branch: branch.trim(),
        commit: commit.trim() || null,
        testCaseIds: selectedTestCaseIds,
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

  const toggleOutlineRow = async (parent: TestRunItem, outlineIdx: number, child: TestRunItem | undefined) => {
    if (!selectedExecution || !draftExecution || !parent.testCase?.refId) return;
    const rowRef = `${parent.testCase.refId}#${outlineIdx}`;
    setRowSaving(rowRef);
    setError(null);
    try {
      if (child) {
        await testRunsApi.removeOutlineExecutionItem(run.id, selectedExecution.id, child.id);
      } else {
        await testRunsApi.addOutlineExecutionItem(run.id, selectedExecution.id, rowRef);
      }
      await onSaved();
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Failed to update Examples row membership.');
    } finally {
      setRowSaving(null);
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
          <div><dt className="text-xs text-[var(--muted-foreground)]">Branch or tag</dt><dd className="font-mono text-xs text-[var(--foreground)]">{configuration.branch}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Repository</dt><dd className="text-[var(--foreground)]">{configuration.workflow?.githubRepoName ?? 'Not configured'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Commit</dt><dd className="font-mono text-xs text-[var(--foreground)]">{configuration.commit ?? 'Branch or tag head'}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Configured test cases</dt><dd className="text-[var(--foreground)]">{configuration.testCaseCount}</dd></div>
          <div><dt className="text-xs text-[var(--muted-foreground)]">Executable scenarios</dt><dd className="text-[var(--foreground)]">{configuration.executableScenarioCount ?? configuration.testCaseCount}</dd></div>
        </dl>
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
          <DialogHeader>
            <DialogTitle>Edit next execution</DialogTitle>
            <DialogDescription>Update this automated run without rewriting any triggered execution.</DialogDescription>
          </DialogHeader>
          <Alert>
            <AlertTitle>Future configuration</AlertTitle>
            <AlertDescription>A new dispatch uses these settings. Rerunning an existing execution continues to use that execution&apos;s original snapshot.</AlertDescription>
          </Alert>
          <FieldGroup>
            <Field data-invalid={!name.trim()}>
              <FieldLabel htmlFor="automation-config-name">Name</FieldLabel>
              <Input id="automation-config-name" value={name} onChange={(event) => setName(event.target.value)} aria-invalid={!name.trim()} />
              {!name.trim() && <FieldError>Name is required.</FieldError>}
            </Field>
            <Field>
              <FieldLabel htmlFor="automation-config-description">Description</FieldLabel>
              <Textarea id="automation-config-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} />
            </Field>
            <Field data-disabled>
              <FieldLabel htmlFor="automation-config-suite">Test suite</FieldLabel>
              <Input id="automation-config-suite" value={configuration.testSuiteName} disabled />
              <FieldDescription>The suite stays fixed; selected cases within it can change.</FieldDescription>
            </Field>
            <Field data-invalid={!workflowId}>
              <FieldLabel>Workflow</FieldLabel>
              <Select value={workflowId ? String(workflowId) : ''} onValueChange={handleWorkflowChange}>
                <SelectTrigger aria-invalid={!workflowId}><SelectValue placeholder="Select workflow" /></SelectTrigger>
                <SelectContent><SelectGroup>{configuration.availableWorkflows.map((workflow) => <SelectItem key={workflow.id} value={String(workflow.id)}>{workflow.name} ({workflow.workflowFile})</SelectItem>)}</SelectGroup></SelectContent>
              </Select>
            </Field>
            <Field data-invalid={!branch.trim()}>
              <div className="flex items-center justify-between gap-2"><FieldLabel htmlFor="automation-config-branch">Branch or tag</FieldLabel><Button type="button" variant="ghost" size="xs" disabled={branchesLoading || !workflowId} onClick={() => setBranchRefresh((value) => value + 1)}>Refresh branches</Button></div>
              <Input id="automation-config-branch" list={branchListId} value={branch} onChange={(event) => setBranch(event.target.value)} placeholder="Select or enter a branch or tag" aria-invalid={!branch.trim()} />
              <datalist id={branchListId}>{branches.map((name) => <option key={name} value={name} />)}</datalist>
              {branchesLoading && <FieldDescription>Loading branches from GitHub…</FieldDescription>}
              {branchesError && <FieldDescription>{branchesError} Manual branch or tag entry is still available.</FieldDescription>}
              {!branchesLoading && !branchesError && selectedWorkflow?.githubRepoName && <FieldDescription>Suggestions from {selectedWorkflow.githubRepoName}; custom branch and tag names are allowed.</FieldDescription>}
            </Field>
            <Field>
              <FieldLabel htmlFor="automation-config-commit">Commit SHA for check reporting (optional)</FieldLabel>
              <Input id="automation-config-commit" value={commit} onChange={(event) => setCommit(event.target.value)} placeholder="Leave blank to skip GitHub check reporting" />
            </Field>
            <Field data-invalid={selectedTestCaseIds.length === 0}>
              <FieldLabel>Test cases for next execution ({selectedTestCaseIds.length})</FieldLabel>
              {loadingOptions ? (
                <div className="flex min-h-32 items-center justify-center"><Spinner /></div>
              ) : (
                <TestCaseSelector
                  folders={folders}
                  testCases={testCases}
                  selected={selectedTestCaseIds}
                  onChange={setSelectedTestCaseIds}
                  loadStatus={{
                    loading: loadingOptions,
                    ...testCaseLoadStatus,
                  }}
                />
              )}
              {selectedTestCaseIds.length === 0 && <FieldError>Select at least one test case.</FieldError>}
            </Field>
            {outlineParents.length > 0 && (
              <Field>
                <FieldLabel>Examples rows for draft execution</FieldLabel>
                <FieldDescription>Remove a row to exclude it from the next automated dispatch.</FieldDescription>
                <div className="space-y-2">
                  {outlineParents.map((parent) => {
                    const rows = compileScenarioOutline(rawContent(parent)) ?? [];
                    return (
                      <div key={parent.id} className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
                        <p className="mb-2 text-sm font-semibold text-[var(--ink)]">{parent.testCase?.refId ?? 'Outline'}</p>
                        <div className="space-y-1">
                          {rows.map((row) => {
                            const child = run.items.find((item) => item.parentOutlineId === parent.id && item.outlineIdx === row.outlineIdx);
                            const rowRef = `${parent.testCase?.refId ?? 'REF'}#${row.outlineIdx}`;
                            const busy = rowSaving === rowRef;
                            return (
                              <div key={rowRef} className="flex items-center justify-between gap-3 rounded-[var(--rounded-sm)] bg-[var(--canvas-soft)] px-2 py-1.5 text-sm">
                                <span className="min-w-0 truncate text-[var(--foreground)]"><span className="font-mono text-xs text-[var(--muted-foreground)]">{rowRef}</span> · {row.title}</span>
                                <Button type="button" size="xs" variant={child ? 'outline' : 'secondary'} disabled={!draftExecution || busy || !parent.testCase?.refId} onClick={() => toggleOutlineRow(parent, row.outlineIdx, child)}>
                                  {busy ? <Spinner data-icon="inline-start" /> : child ? 'Included' : 'Add row'}
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Field>
            )}
          </FieldGroup>
          {error && <Alert variant="destructive"><AlertTitle>{conflict ? 'Configuration changed' : 'Unable to save'}</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          {conflict && <Button type="button" variant="outline" onClick={() => loadConfiguration().then(() => setConflict(false))}>Reload latest settings</Button>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={saving}>Cancel</Button>
            <Button type="button" onClick={handleSave} disabled={saving || !dirty || Boolean(validationError) || loadingOptions}>{saving && <Spinner data-icon="inline-start" />}Save next execution</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
