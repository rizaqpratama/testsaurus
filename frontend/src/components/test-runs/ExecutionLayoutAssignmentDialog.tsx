'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExecutionLayout, Folder, LayoutSelectionSlot, TestCase } from '@/types';
import {
  assignLayoutSlotsToJob,
  buildLayoutSelectionSlots,
  findLayoutSlotJobIndex,
  unassignLayoutSlots,
} from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import {
  executionLayoutJobName,
  executionLayoutSlotKey,
  formatExecutionLayoutJobLabel,
  sortLayoutSlots,
  summarizeLayoutDraftChanges,
} from '@/lib/execution-layout-assignment';
import { buildOutlineSelectionList } from '@/lib/execution-layout-selection';
import { buildDescendantFolderIdMap } from '@/lib/folder-counts';
import {
  flattenAssignmentTreeRows,
  slotIndicesForAssignmentRow,
  type AssignmentTreeRow,
} from '@/lib/assignment-tree-rows';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import TestCaseExplorerShell from '@/components/test-cases/TestCaseExplorerShell';
import { DEFAULT_TEST_CASE_SORT } from '@/components/test-cases/TestCaseSortControl';
import { useTestCaseFilter } from '@/components/test-cases/hooks/useTestCaseFilter';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';
import ExecutionLayoutAssignmentVirtualList, {
  useAssignmentTreeExpansion,
} from '@/components/test-runs/ExecutionLayoutAssignmentVirtualList';

type AssignmentFilter = 'unassigned' | 'assigned-to-job' | 'all';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: number;
  layout: ExecutionLayout;
  /** Called once, with the staged layout, when the user saves. */
  onChange: (layout: ExecutionLayout) => void;
  /** Called after a save with a one-line description of what changed. */
  onSaved?: (summary: string) => void;
  folders: Folder[];
  testCases: TestCase[];
  selectedTestCaseIds: number[];
  outlineSelections: Record<number, number[]>;
  outlineRowCountByCase: Record<number, number>;
  initialJobIndex?: number;
}

export default function ExecutionLayoutAssignmentDialog({
  open,
  onOpenChange,
  projectId,
  layout,
  onChange,
  onSaved,
  folders,
  testCases,
  selectedTestCaseIds,
  outlineSelections,
  outlineRowCountByCase,
  initialJobIndex = 0,
}: Props) {
  const [activeJobIndex, setActiveJobIndex] = useState(initialJobIndex);
  const [filter, setFilter] = useState<AssignmentFilter>('all');
  // Every action edits this copy; nothing reaches the parent until Save.
  const [draft, setDraft] = useState<ExecutionLayout>(layout);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [sort, setSort] = useState<TestCaseSort>(DEFAULT_TEST_CASE_SORT);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const selectionAnchorRef = useRef<number | null>(null);

  const testCaseFilter = useTestCaseFilter(projectId, sort);

  const outlineSelectionList = useMemo(
    () => buildOutlineSelectionList(outlineSelections),
    [outlineSelections],
  );

  const testCaseById = useMemo(
    () => new Map(testCases.map((testCase) => [testCase.id, testCase])),
    [testCases],
  );

  const selectedCaseIdSet = useMemo(
    () => new Set(selectedTestCaseIds),
    [selectedTestCaseIds],
  );

  const allSlots = useMemo(
    () => buildLayoutSelectionSlots(selectedTestCaseIds, outlineSelectionList, outlineRowCountByCase),
    [outlineRowCountByCase, outlineSelectionList, selectedTestCaseIds],
  );

  const allowedCaseIds = useMemo(() => {
    if (!testCaseFilter.applied) return selectedCaseIdSet;
    const fromFilter = new Set((testCaseFilter.results ?? []).map((testCase) => testCase.id));
    return new Set(selectedTestCaseIds.filter((testCaseId) => fromFilter.has(testCaseId)));
  }, [selectedCaseIdSet, selectedTestCaseIds, testCaseFilter.applied, testCaseFilter.results]);

  useEffect(() => {
    if (!open) return;
    setActiveJobIndex(initialJobIndex);
    setFilter('all');
    setDraft(layout);
    setConfirmDiscardOpen(false);
    setSort(DEFAULT_TEST_CASE_SORT);
    setSelectedKeys(new Set());
    selectionAnchorRef.current = null;
    testCaseFilter.clear();
  }, [open, initialJobIndex, testCaseFilter.clear]);

  const visibleSlots = useMemo(() => {
    const filtered = allSlots.filter((slot) => {
      if (!allowedCaseIds.has(slot.testCaseId)) return false;

      const assignedJobIndex = findLayoutSlotJobIndex(
        draft,
        slot,
        outlineRowCountByCase,
        outlineSelectionList,
      );
      if (filter === 'unassigned' && assignedJobIndex != null) return false;
      if (filter === 'assigned-to-job' && assignedJobIndex !== activeJobIndex) return false;
      return true;
    });
    return sortLayoutSlots(filtered, testCaseById, sort);
  }, [
    activeJobIndex,
    allSlots,
    allowedCaseIds,
    draft,
    filter,
    outlineRowCountByCase,
    outlineSelectionList,
    sort,
    testCaseById,
  ]);

  const descendantFolderIds = useMemo(() => buildDescendantFolderIdMap(folders), [folders]);
  const {
    expandedFolders,
    expandedCases,
    toggleFolderExpanded,
    toggleCaseExpanded,
  } = useAssignmentTreeExpansion(folders, allSlots, testCaseById, open);

  const treeRows = useMemo(
    () => flattenAssignmentTreeRows({
      folders,
      slots: visibleSlots,
      testCaseById,
      expandedFolders,
      expandedCases,
      descendantFolderIds,
    }),
    [
      descendantFolderIds,
      expandedCases,
      expandedFolders,
      folders,
      testCaseById,
      visibleSlots,
    ],
  );

  const slotKeysForIndices = (indices: number[]) => indices.map(
    (slotIndex) => executionLayoutSlotKey(visibleSlots[slotIndex]),
  );

  const toggleTreeRow = (rowIndex: number, row: AssignmentTreeRow, shiftKey: boolean) => {
    if (shiftKey && selectionAnchorRef.current != null) {
      const start = Math.min(selectionAnchorRef.current, rowIndex);
      const end = Math.max(selectionAnchorRef.current, rowIndex);
      setSelectedKeys((current) => {
        const next = new Set(current);
        for (let index = start; index <= end; index += 1) {
          slotKeysForIndices(slotIndicesForAssignmentRow(treeRows[index])).forEach((key) => next.add(key));
        }
        return next;
      });
      selectionAnchorRef.current = rowIndex;
      return;
    }

    selectionAnchorRef.current = rowIndex;
    const keys = slotKeysForIndices(slotIndicesForAssignmentRow(row));
    const allSelected = keys.length > 0 && keys.every((key) => selectedKeys.has(key));
    setSelectedKeys((current) => {
      const next = new Set(current);
      keys.forEach((key) => {
        if (allSelected) next.delete(key);
        else next.add(key);
      });
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedKeys(new Set(visibleSlots.map(executionLayoutSlotKey)));
  };

  const clearSelection = () => {
    setSelectedKeys(new Set());
    selectionAnchorRef.current = null;
  };

  const selectedSlots = useMemo(
    () => allSlots.filter((slot) => (
      selectedKeys.has(executionLayoutSlotKey(slot)) && allowedCaseIds.has(slot.testCaseId)
    )),
    [allSlots, allowedCaseIds, selectedKeys],
  );
  const activeJob = draft.jobs[activeJobIndex];
  const activeJobLabel = activeJob ? formatExecutionLayoutJobLabel(activeJob, activeJobIndex) : 'this job';
  const scopeHelper = `Select scenarios, then assign or move them to ${activeJobLabel}, or unassign them. Changes apply when you save.`;
  const emptyState = visibleSlots.length === 0;
  const searchApplied = Boolean(testCaseFilter.applied);

  const changeSummary = useMemo(
    () => summarizeLayoutDraftChanges(layout, draft, allSlots, outlineRowCountByCase, outlineSelectionList),
    [allSlots, draft, layout, outlineRowCountByCase, outlineSelectionList],
  );
  const dirty = changeSummary.text.length > 0;

  const applyAssign = (slots: LayoutSelectionSlot[]) => {
    if (!slots.length) return;
    setDraft(assignLayoutSlotsToJob(
      draft,
      activeJobIndex,
      slots,
      outlineRowCountByCase,
      outlineSelectionList,
    ));
    clearSelection();
  };

  const applyUnassign = (slots: LayoutSelectionSlot[]) => {
    if (!slots.length) return;
    setDraft(unassignLayoutSlots(
      draft,
      slots,
      outlineRowCountByCase,
      outlineSelectionList,
    ));
    clearSelection();
  };

  const requestClose = () => {
    if (dirty) setConfirmDiscardOpen(true);
    else onOpenChange(false);
  };

  const save = () => {
    if (dirty) {
      onChange(draft);
      onSaved?.(changeSummary.text);
    }
    onOpenChange(false);
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(next) => { if (next) onOpenChange(true); else requestClose(); }}>
      <DialogContent
        className="flex max-h-[90vh] min-h-[24rem] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        data-testid="execution-layout-assignment-dialog"
      >
        <DialogHeader className="shrink-0 px-4 pt-4">
          <DialogTitle>Manage assignments</DialogTitle>
          <DialogDescription>
            Select scenarios, then assign, move or unassign them. Changes apply when you save.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 py-4">
          <div className="flex flex-col gap-1">
            <label className="flex flex-col gap-1 sm:max-w-xs">
              <span className="text-xs font-semibold text-[var(--ink)]">Show</span>
              <Select
                value={filter}
                onValueChange={(value) => {
                  setFilter(value as AssignmentFilter);
                  clearSelection();
                }}
              >
                <SelectTrigger data-testid="execution-layout-assignment-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectItem value="all">All scenarios</SelectItem>
                  <SelectItem value="unassigned">Unassigned only</SelectItem>
                  <SelectItem value="assigned-to-job">Assigned to target job</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <span
              className="text-xs text-[var(--muted-foreground)]"
              data-testid="execution-layout-assignment-scope-helper"
              aria-live="polite"
            >
              {scopeHelper}
            </span>
          </div>

          <TestCaseExplorerShell
            projectId={projectId}
            sort={sort}
            onSortChange={setSort}
            filter={testCaseFilter}
            variant="compact"
            onFilterApply={() => {
              testCaseFilter.apply();
              selectionAnchorRef.current = null;
            }}
            onFilterClear={() => {
              testCaseFilter.clear();
              selectionAnchorRef.current = null;
            }}
          />

          <div className="flex flex-wrap items-end gap-2" data-testid="execution-layout-assignment-actions">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-semibold text-[var(--ink)]">Target job</span>
              <Select
                value={String(activeJobIndex)}
                // Keep the selection: the usual flow is select first, then pick the target.
                onValueChange={(value) => setActiveJobIndex(Number(value))}
              >
                <SelectTrigger
                  className="w-full min-w-48"
                  data-testid="execution-layout-assignment-job"
                  title={activeJob ? executionLayoutJobName(activeJob, activeJobIndex) : undefined}
                >
                  <SelectValue placeholder="Select job" />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  {draft.jobs.map((job, jobIndex) => (
                    <SelectItem
                      key={jobIndex}
                      value={String(jobIndex)}
                      title={executionLayoutJobName(job, jobIndex)}
                    >
                      {formatExecutionLayoutJobLabel(job, jobIndex)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <Button
              type="button"
              variant="cta"
              size="sm"
              disabled={!selectedSlots.length}
              onClick={() => applyAssign(selectedSlots)}
              data-testid="execution-layout-assign-selected"
            >
              Assign/Move ({selectedSlots.length})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!selectedSlots.length}
              onClick={() => applyUnassign(selectedSlots)}
              data-testid="execution-layout-unassign-selected"
            >
              Unassign ({selectedSlots.length})
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
            <span data-testid="execution-layout-assignment-visible-count">
              {visibleSlots.length} scenario{visibleSlots.length === 1 ? '' : 's'} shown
              {selectedSlots.length ? ` · ${selectedSlots.length} selected` : ''}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={!visibleSlots.length}
                onClick={selectAllVisible}
                data-testid="execution-layout-select-all-visible"
              >
                Select all shown
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={!selectedSlots.length}
                onClick={clearSelection}
                data-testid="execution-layout-clear-selection"
              >
                Clear selection
              </Button>
            </div>
          </div>

          {emptyState ? (
            <div
              className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-6 text-center text-sm text-[var(--muted-foreground)]"
              data-testid="execution-layout-assignment-list"
            >
              <span>
                {searchApplied
                  ? 'No scenarios match the current search filter.'
                  : filter === 'unassigned'
                    ? 'Every selected scenario is already assigned to a job.'
                    : 'No scenarios match this filter.'}
              </span>
              <div className="flex flex-wrap justify-center gap-2">
                {searchApplied && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      testCaseFilter.clear();
                      selectionAnchorRef.current = null;
                    }}
                    data-testid="execution-layout-clear-search-filter"
                  >
                    Clear search filter
                  </Button>
                )}
                {filter !== 'all' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => {
                      setFilter('all');
                      clearSelection();
                    }}
                    data-testid="execution-layout-show-all-scenarios"
                  >
                    Show all scenarios
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex min-h-48 flex-1 flex-col overflow-hidden">
            <ExecutionLayoutAssignmentVirtualList
              className="h-full min-h-48"
              folders={folders}
              slots={visibleSlots}
              layout={draft}
              testCaseById={testCaseById}
              outlineRowCountByCase={outlineRowCountByCase}
              outlineSelectionList={outlineSelectionList}
              selectedKeys={selectedKeys}
              showAssignedJob
              expandedFolders={expandedFolders}
              expandedCases={expandedCases}
              onToggleFolderExpanded={toggleFolderExpanded}
              onToggleCaseExpanded={toggleCaseExpanded}
              onToggleRow={toggleTreeRow}
            />
            </div>
          )}
        </div>

        <DialogFooter
          className="mt-auto shrink-0 gap-2 !mx-0 !mb-0 border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="execution-layout-assignment-footer"
        >
          <span
            className="min-w-0 text-xs text-[var(--muted-foreground)]"
            data-testid="execution-layout-assignment-summary"
            aria-live="polite"
          >
            {dirty ? changeSummary.text : 'No changes yet.'}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={requestClose}
              data-testid="execution-layout-assignment-cancel"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="cta"
              size="sm"
              disabled={!dirty}
              onClick={save}
              data-testid="execution-layout-assignment-save"
            >
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <ConfirmDialog
      open={confirmDiscardOpen}
      title="Discard staged changes?"
      description="Your assignment changes have not been saved."
      confirmLabel="Discard"
      onConfirm={() => {
        setConfirmDiscardOpen(false);
        onOpenChange(false);
      }}
      onCancel={() => setConfirmDiscardOpen(false)}
    />
    </>
  );
}
