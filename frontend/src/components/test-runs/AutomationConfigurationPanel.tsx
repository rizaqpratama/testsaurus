'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Settings2 } from 'lucide-react';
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
import { compileScenarioOutline, extractSnapshotContent } from '@/lib/gherkin';
import {
  buildOutlineRowRef,
  isDraftExecution,
  isOutlineParentItem,
  outlineParentRef,
} from '@/lib/test-run-items';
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

export default function AutomationConfigurationPanel({ run, selectedExecution, onSaved, onSuccess }: Props) {
  const canEdit = useHasScope(Scope.WRITE_TEST_RUNS);
  const branchListId = useId();
  const [configuration, setConfiguration] = useState<TestRunAutomationConfiguration | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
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
  const draftExecution = isDraftExecution(selectedExecution);
  const outlineParents = useMemo(
    () => run.items.filter((item) => isOutlineParentItem(item)),
    [run.items],
  );
  const collapseParentsByDefault = outlineParents.length > 3;
  const [rowSaving, setRowSaving] = useState<string | null>(null);
  const [membershipPanelHidden, setMembershipPanelHidden] = useState(false);
  const [membershipSearch, setMembershipSearch] = useState('');
  const [expandedParents, setExpandedParents] = useState<Set<number>>(() => (
    collapseParentsByDefault ? new Set() : new Set(outlineParents.map((parent) => parent.id))
  ));

  const membershipQuery = membershipSearch.trim().toLowerCase();

  const filteredOutlineParents = useMemo(() => {
    if (!membershipQuery) return outlineParents;
    return outlineParents.filter((parent) => {
      const rows = compileScenarioOutline(extractSnapshotContent(parent.snapshotSteps)) ?? [];
      const siblings = run.items.filter((item) => item.parentOutlineId === parent.id);
      const parentRef = outlineParentRef(parent, siblings);
      const parentTitle = (parent.snapshotTitle || parent.testCase?.title || '').toLowerCase();
      if (parentRef.toLowerCase().includes(membershipQuery) || parentTitle.includes(membershipQuery)) {
        return true;
      }
      return rows.some((row) => {
        const rowRef = buildOutlineRowRef(parent, row.outlineIdx, siblings);
        return (rowRef ?? '').toLowerCase().includes(membershipQuery)
          || row.title.toLowerCase().includes(membershipQuery);
      });
    });
  }, [membershipQuery, outlineParents, run.items]);

  const appliedMembershipQuery = useRef<string | null>(null);
  useEffect(() => {
    // A membership toggle refreshes run items and rebuilds these lists. Only the
    // search query should change which parents are open; otherwise a check collapses
    // every outline the user had expanded.
    if (appliedMembershipQuery.current === membershipQuery) return;
    appliedMembershipQuery.current = membershipQuery;
    if (membershipQuery) {
      setExpandedParents(new Set(filteredOutlineParents.map((parent) => parent.id)));
      return;
    }
    setExpandedParents(
      collapseParentsByDefault ? new Set() : new Set(outlineParents.map((parent) => parent.id)),
    );
  }, [membershipQuery, filteredOutlineParents, collapseParentsByDefault, outlineParents]);

  const toggleParentExpanded = (parentId: number) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  };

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
    selectedTestCaseIds.some((id, index) => id !== configuration!.testCaseIds[index])
  );

  const validationError = !name.trim() || !workflowId || !branch.trim() || selectedTestCaseIds.length === 0;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setError(null);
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
    if (!selectedExecution || !draftExecution) return;
    const siblings = run.items.filter((item) => item.parentOutlineId === parent.id);
    const rowRef = buildOutlineRowRef(parent, outlineIdx, siblings);
    if (!rowRef) return;
    setRowSaving(rowRef);
    setMembershipError(null);
    try {
      if (child) {
        await testRunsApi.removeOutlineExecutionItem(run.id, selectedExecution.id, child.id);
      } else {
        await testRunsApi.addOutlineExecutionItem(run.id, selectedExecution.id, rowRef);
      }
      await onSaved();
    } catch (caught: unknown) {
      setMembershipError(caught instanceof Error ? caught.message : 'Failed to update Examples row membership.');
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

      {outlineParents.length > 0 && (
        <section
          className="flex flex-col gap-3 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
          data-testid="outline-membership-panel"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">
                Example rows for Execution #{selectedExecution?.executionIndex ?? '—'}
              </h2>
              {membershipPanelHidden ? (
                <p className="text-sm text-[var(--muted-foreground)]">
                  {outlineParents.length} scenario outline{outlineParents.length === 1 ? '' : 's'}
                </p>
              ) : (
                <p className="text-sm text-[var(--muted-foreground)]">
                  Row membership applies to the selected execution only. It is separate from the next-execution test-case list and freezes once this build is dispatched.
                </p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setMembershipPanelHidden((hidden) => !hidden)}
              data-testid="membership-toggle-panel"
            >
              {membershipPanelHidden ? 'Show' : 'Hide'}
            </Button>
          </div>
          {!membershipPanelHidden && (
            <>
          {!draftExecution && (
            <p
              className="rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
              data-testid="membership-frozen-banner"
            >
              Row membership is frozen because this build has been dispatched.
            </p>
          )}
          <Input
            type="search"
            value={membershipSearch}
            onChange={(event) => setMembershipSearch(event.target.value)}
            placeholder="Search ref or title…"
            aria-label="Search outline rows"
            data-testid="membership-search"
          />
          <div className="space-y-2">
            {filteredOutlineParents.map((parent) => {
              const rows = compileScenarioOutline(extractSnapshotContent(parent.snapshotSteps)) ?? [];
              const siblings = run.items.filter((item) => item.parentOutlineId === parent.id);
              const parentRef = outlineParentRef(parent, siblings);
              const parentTitle = parent.snapshotTitle || parent.testCase?.title || 'Untitled';
              const expanded = expandedParents.has(parent.id);
              return (
                <div key={parent.id} className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3" data-testid={`outline-parent-${parent.id}`}>
                  <button
                    type="button"
                    onClick={() => toggleParentExpanded(parent.id)}
                    aria-expanded={expanded}
                    className="mb-2 flex w-full items-center gap-2 text-left"
                    data-testid={`toggle-outline-parent-${parent.id}`}
                  >
                    {expanded ? <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted-foreground)]" />}
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--ink)]">
                      <span className="font-mono text-xs text-[var(--muted-foreground)]">{parentRef}</span>
                      {' · '}
                      {parentTitle}
                    </span>
                    <span className="shrink-0 text-xs text-[var(--muted-foreground)]">
                      {siblings.length}/{rows.length} included
                    </span>
                  </button>
                  {expanded && (
                    <div className="space-y-1">
                      {rows.map((row) => {
                        const child = siblings.find((item) => item.outlineIdx === row.outlineIdx);
                        const rowRef = buildOutlineRowRef(parent, row.outlineIdx, siblings);
                        const displayRef = rowRef ?? `${parentRef}#${row.outlineIdx}`;
                        const included = Boolean(child);
                        const busy = rowRef != null && rowSaving === rowRef;
                        const canToggle = canEdit && draftExecution && rowRef != null;
                        const executionLabel = `Execution #${selectedExecution?.executionIndex ?? ''}`;
                        return (
                          <label
                            key={row.outlineIdx}
                            className={`flex min-h-9 items-center gap-3 rounded-[var(--rounded-sm)] bg-[var(--canvas-soft)] px-2 py-1.5 text-sm ${canToggle && !busy ? 'cursor-pointer hover:bg-[var(--surface-300)]' : 'cursor-default'}`}
                            data-testid={`outline-row-${row.outlineIdx}`}
                          >
                            {busy ? (
                              <Spinner className="h-4 w-4 shrink-0" />
                            ) : (
                              <input
                                type="checkbox"
                                className="h-4 w-4 shrink-0 rounded border-[var(--hairline)] accent-[var(--accent)] disabled:cursor-default"
                                checked={included}
                                disabled={!canToggle}
                                aria-busy={busy}
                                aria-label={`${included ? 'Remove' : 'Include'} ${displayRef} in ${executionLabel}`}
                                title={canToggle ? undefined : 'Row membership is frozen for this execution'}
                                data-testid={included ? `remove-row-${row.outlineIdx}` : `add-row-${row.outlineIdx}`}
                                onChange={() => { void toggleOutlineRow(parent, row.outlineIdx, child); }}
                              />
                            )}
                            <span className="min-w-0 truncate text-[var(--foreground)]">
                              <span className="font-mono text-xs text-[var(--muted-foreground)]">{displayRef}</span>
                              {' · '}
                              {row.title}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {membershipError && (
            <Alert variant="destructive">
              <AlertTitle>Unable to update row membership</AlertTitle>
              <AlertDescription>{membershipError}</AlertDescription>
            </Alert>
          )}
            </>
          )}
        </section>
      )}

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
