'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExecutionLayout, LayoutSelectionSlot, TestCase } from '@/types';
import {
  assignLayoutSlotsToJob,
  buildLayoutSelectionSlots,
  findLayoutSlotJobIndex,
  removeLayoutSlotsFromJob,
} from '@/types';
import type { TestCaseSort } from '@/lib/api/test-cases';
import {
  executionLayoutJobName,
  executionLayoutSlotKey,
  formatExecutionLayoutJobLabel,
  sortLayoutSlots,
} from '@/lib/execution-layout-assignment';
import { buildOutlineSelectionList } from '@/lib/execution-layout-selection';
import Button from '@/components/ui/Button';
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
import ExecutionLayoutAssignmentVirtualList from '@/components/test-runs/ExecutionLayoutAssignmentVirtualList';

type AssignmentFilter = 'unassigned' | 'assigned-to-job' | 'all';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: number;
  layout: ExecutionLayout;
  onChange: (layout: ExecutionLayout) => void;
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
  testCases,
  selectedTestCaseIds,
  outlineSelections,
  outlineRowCountByCase,
  initialJobIndex = 0,
}: Props) {
  const [activeJobIndex, setActiveJobIndex] = useState(initialJobIndex);
  const [filter, setFilter] = useState<AssignmentFilter>('unassigned');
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
    setFilter('unassigned');
    setSort(DEFAULT_TEST_CASE_SORT);
    setSelectedKeys(new Set());
    selectionAnchorRef.current = null;
    testCaseFilter.clear();
  }, [open, initialJobIndex, testCaseFilter.clear]);

  const visibleSlots = useMemo(() => {
    const filtered = allSlots.filter((slot) => {
      if (!allowedCaseIds.has(slot.testCaseId)) return false;

      const assignedJobIndex = findLayoutSlotJobIndex(
        layout,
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
    filter,
    layout,
    outlineRowCountByCase,
    outlineSelectionList,
    sort,
    testCaseById,
  ]);

  const toggleSlot = (index: number, slot: LayoutSelectionSlot, shiftKey: boolean) => {
    const key = executionLayoutSlotKey(slot);
    if (shiftKey && selectionAnchorRef.current != null) {
      const start = Math.min(selectionAnchorRef.current, index);
      const end = Math.max(selectionAnchorRef.current, index);
      setSelectedKeys((current) => {
        const next = new Set(current);
        for (let rowIndex = start; rowIndex <= end; rowIndex += 1) {
          next.add(executionLayoutSlotKey(visibleSlots[rowIndex]));
        }
        return next;
      });
      return;
    }

    selectionAnchorRef.current = index;
    setSelectedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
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
    () => visibleSlots.filter((slot) => selectedKeys.has(executionLayoutSlotKey(slot))),
    [selectedKeys, visibleSlots],
  );

  const applyAssign = (slots: LayoutSelectionSlot[]) => {
    if (!slots.length) return;
    onChange(assignLayoutSlotsToJob(
      layout,
      activeJobIndex,
      slots,
      outlineRowCountByCase,
      outlineSelectionList,
    ));
    clearSelection();
  };

  const applyRemove = (slots: LayoutSelectionSlot[]) => {
    if (!slots.length) return;
    onChange(removeLayoutSlotsFromJob(
      layout,
      activeJobIndex,
      slots,
      outlineRowCountByCase,
      outlineSelectionList,
    ));
    clearSelection();
  };

  const activeJob = layout.jobs[activeJobIndex];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[90vh] min-h-[24rem] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        data-testid="execution-layout-assignment-dialog"
      >
        <DialogHeader className="shrink-0 px-4 pt-4">
          <DialogTitle>Manage assignments</DialogTitle>
          <DialogDescription>
            Assign executable scenarios to jobs. Unassigned view hides scenarios already placed on other jobs.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-[var(--ink)]">Assign to job</span>
              <Select
                value={String(activeJobIndex)}
                onValueChange={(value) => {
                  setActiveJobIndex(Number(value));
                  clearSelection();
                }}
              >
                <SelectTrigger
                  className="w-full min-w-0"
                  data-testid="execution-layout-assignment-job"
                  title={activeJob ? executionLayoutJobName(activeJob, activeJobIndex) : undefined}
                >
                  <span className="truncate">
                    {activeJob
                      ? formatExecutionLayoutJobLabel(activeJob, activeJobIndex)
                      : 'Select job'}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  {layout.jobs.map((job, jobIndex) => (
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
            <label className="flex flex-col gap-1">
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
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned only</SelectItem>
                  <SelectItem value="assigned-to-job">Assigned to this job</SelectItem>
                  <SelectItem value="all">All selected</SelectItem>
                </SelectContent>
              </Select>
            </label>
          </div>

          <TestCaseExplorerShell
            projectId={projectId}
            sort={sort}
            onSortChange={setSort}
            filter={testCaseFilter}
            variant="compact"
            onFilterApply={() => {
              testCaseFilter.apply();
              clearSelection();
            }}
            onFilterClear={() => {
              testCaseFilter.clear();
              clearSelection();
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
            <span data-testid="execution-layout-assignment-visible-count">
              {visibleSlots.length} scenario{visibleSlots.length === 1 ? '' : 's'} shown
              {selectedKeys.size ? ` · ${selectedKeys.size} selected` : ''}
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
                disabled={!selectedKeys.size}
                onClick={clearSelection}
                data-testid="execution-layout-clear-selection"
              >
                Clear selection
              </Button>
              {filter === 'unassigned' && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!visibleSlots.length}
                  onClick={() => applyAssign(visibleSlots)}
                  data-testid="execution-layout-assign-visible"
                >
                  Assign all shown
                </Button>
              )}
              {filter === 'assigned-to-job' && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={!visibleSlots.length}
                  onClick={() => applyRemove(visibleSlots)}
                  data-testid="execution-layout-remove-visible"
                >
                  Remove all shown
                </Button>
              )}
            </div>
          </div>

          {visibleSlots.length === 0 ? (
            <div
              className="flex flex-1 items-center justify-center rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-6 text-center text-sm text-[var(--muted-foreground)]"
              data-testid="execution-layout-assignment-list"
            >
              {filter === 'unassigned'
                ? 'Every selected scenario is already assigned to a job.'
                : 'No scenarios match this filter.'}
            </div>
          ) : (
            <ExecutionLayoutAssignmentVirtualList
              className="min-h-0 flex-1"
              slots={visibleSlots}
              layout={layout}
              testCaseById={testCaseById}
              outlineRowCountByCase={outlineRowCountByCase}
              outlineSelectionList={outlineSelectionList}
              selectedKeys={selectedKeys}
              showAssignedJob={filter === 'all'}
              onToggleSlot={toggleSlot}
            />
          )}
        </div>

        <DialogFooter
          className="mt-auto shrink-0 gap-2 !mx-0 !mb-0 border-t border-[var(--hairline)] bg-[var(--canvas-soft)] px-4 py-3 sm:flex-row sm:justify-between"
          data-testid="execution-layout-assignment-footer"
        >
          <div className="flex flex-wrap gap-2">
            {filter === 'unassigned' && (
              <Button
                type="button"
                variant="cta"
                size="sm"
                disabled={!selectedSlots.length}
                onClick={() => applyAssign(selectedSlots)}
                data-testid="execution-layout-assign-selected"
              >
                Assign selected ({selectedSlots.length})
              </Button>
            )}
            {filter === 'assigned-to-job' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!selectedSlots.length}
                onClick={() => applyRemove(selectedSlots)}
                data-testid="execution-layout-remove-selected"
              >
                Remove selected ({selectedSlots.length})
              </Button>
            )}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
