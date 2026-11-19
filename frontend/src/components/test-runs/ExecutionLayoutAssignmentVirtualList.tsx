'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { ExecutionLayout, Folder, LayoutSelectionSlot, TestCase } from '@/types';
import { findLayoutSlotJobIndex } from '@/types';
import { buildDescendantFolderIdMap } from '@/lib/folder-counts';
import {
  ASSIGNMENT_TREE_FOLDER_ROW_HEIGHT,
  ASSIGNMENT_TREE_ROW_HEIGHT,
  ASSIGNMENT_TREE_CASE_META_ROW_HEIGHT,
  type AssignmentTreeRow,
  collectDefaultExpandedAssignmentCases,
  collectDefaultExpandedAssignmentFolders,
  flattenAssignmentTreeRows,
  slotIndicesForAssignmentRow,
} from '@/lib/assignment-tree-rows';
import {
  buildOutlineRowsByCaseId,
  executionLayoutJobName,
  executionLayoutSlotKey,
  formatAssignmentSlotDisplay,
} from '@/lib/execution-layout-assignment';
import VirtualizedScrollList from '@/components/ui/VirtualizedScrollList';
import TestCaseRefTitle from '@/components/test-cases/TestCaseRefTitle';
import { cn } from '@/lib/cn';

interface Props {
  className?: string;
  folders: Folder[];
  slots: LayoutSelectionSlot[];
  layout: ExecutionLayout;
  testCaseById: Map<number, TestCase>;
  outlineRowCountByCase: Record<number, number>;
  outlineSelectionList: Array<{ testCaseId: number; rowIndexes: number[] }>;
  selectedKeys: Set<string>;
  showAssignedJob: boolean;
  onToggleRow: (rowIndex: number, row: AssignmentTreeRow, shiftKey: boolean) => void;
  onToggleFolderExpanded: (folderId: number) => void;
  onToggleCaseExpanded: (testCaseId: number) => void;
  expandedFolders: Set<number>;
  expandedCases: Set<number>;
}

function rowHeight(row: AssignmentTreeRow): number {
  if (row.type === 'folder') {
    return ASSIGNMENT_TREE_FOLDER_ROW_HEIGHT;
  }
  if (row.type === 'case' && row.showOutlineChildren) {
    return ASSIGNMENT_TREE_CASE_META_ROW_HEIGHT;
  }
  if (row.type === 'slot') {
    return ASSIGNMENT_TREE_ROW_HEIGHT + 8;
  }
  return ASSIGNMENT_TREE_ROW_HEIGHT;
}

export default function ExecutionLayoutAssignmentVirtualList({
  className,
  folders,
  slots,
  layout,
  testCaseById,
  outlineRowCountByCase,
  outlineSelectionList,
  selectedKeys,
  showAssignedJob,
  onToggleRow,
  onToggleFolderExpanded,
  onToggleCaseExpanded,
  expandedFolders,
  expandedCases,
}: Props) {
  const descendantFolderIds = useMemo(() => buildDescendantFolderIdMap(folders), [folders]);
  const outlineRowsByCaseId = useMemo(
    () => buildOutlineRowsByCaseId(testCaseById.values()),
    [testCaseById],
  );

  const rows = useMemo(
    () => flattenAssignmentTreeRows({
      folders,
      slots,
      testCaseById,
      expandedFolders,
      expandedCases,
      descendantFolderIds,
    }),
    [descendantFolderIds, expandedCases, expandedFolders, folders, slots, testCaseById],
  );

  // Per folder: how many of its scenarios sit on each job. Computed once per
  // layout/slot change rather than per rendered row.
  const folderAssignment = useMemo(() => {
    const jobIndexBySlot = slots.map((slot) => findLayoutSlotJobIndex(
      layout,
      slot,
      outlineRowCountByCase,
      outlineSelectionList,
    ));
    const byFolder = new Map<number, { assigned: number; total: number; title: string }>();
    for (const row of rows) {
      if (row.type !== 'folder') continue;
      const perJob = new Map<number, number>();
      let unassigned = 0;
      for (const slotIndex of row.slotIndices) {
        const jobIndex = jobIndexBySlot[slotIndex];
        if (jobIndex == null) unassigned += 1;
        else perJob.set(jobIndex, (perJob.get(jobIndex) ?? 0) + 1);
      }
      const parts = [...perJob.entries()]
        .sort(([left], [right]) => left - right)
        .map(([jobIndex, count]) => `${executionLayoutJobName(layout.jobs[jobIndex], jobIndex)}: ${count}`);
      parts.push(`Unassigned: ${unassigned}`);
      byFolder.set(row.folderId, {
        assigned: row.slotIndices.length - unassigned,
        total: row.slotIndices.length,
        title: parts.join(' · '),
      });
    }
    return byFolder;
  }, [layout, outlineRowCountByCase, outlineSelectionList, rows, slots]);

  const isRowFullySelected = (row: AssignmentTreeRow) => {
    const indices = slotIndicesForAssignmentRow(row);
    return indices.length > 0 && indices.every((index) => selectedKeys.has(executionLayoutSlotKey(slots[index])));
  };

  const isRowPartiallySelected = (row: AssignmentTreeRow) => {
    const indices = slotIndicesForAssignmentRow(row);
    const selectedCount = indices.filter((index) => selectedKeys.has(executionLayoutSlotKey(slots[index]))).length;
    return selectedCount > 0 && selectedCount < indices.length;
  };

  const renderRow = (index: number, style: CSSProperties) => {
    const row = rows[index];
    const fullySelected = isRowFullySelected(row);
    const partiallySelected = isRowPartiallySelected(row);

    if (row.type === 'folder') {
      const expanded = expandedFolders.has(row.folderId);
      const assignment = folderAssignment.get(row.folderId);

      return (
        <div
          className="flex h-full items-center gap-2 rounded px-2 transition-colors hover:bg-[var(--canvas-soft)]"
          style={{ ...style, paddingLeft: `${8 + row.depth * 16}px` }}
        >
          <button
            type="button"
            onClick={() => onToggleFolderExpanded(row.folderId)}
            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            data-testid={`execution-layout-folder-${row.folderId}-toggle`}
            aria-label={expanded ? 'Collapse folder' : 'Expand folder'}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`transition-transform ${expanded ? 'rotate-90' : ''}`}
            >
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
          {row.slotIndices.length > 0 && (
            <input
              type="checkbox"
              className="rounded border-[var(--hairline)]"
              checked={fullySelected}
              ref={(element) => { if (element) element.indeterminate = partiallySelected; }}
              onChange={(event) => onToggleRow(index, row, (event.nativeEvent as MouseEvent).shiftKey)}
              data-testid={`execution-layout-folder-${row.folderId}-checkbox`}
              aria-label={`Select all scenarios in folder ${row.folderName}`}
            />
          )}
          <span
            className="flex-1 cursor-pointer select-none text-sm font-medium text-[var(--ink)]"
            onClick={() => onToggleFolderExpanded(row.folderId)}
          >
            {row.folderName}
          </span>
          {row.slotIndices.length > 0 && (
            <span
              className="text-xs text-[var(--muted-foreground)]"
              title={assignment?.title}
              data-testid={`execution-layout-folder-${row.folderId}-assigned`}
            >
              {assignment?.assigned ?? 0}/{row.slotIndices.length} assigned
            </span>
          )}
        </div>
      );
    }

    if (row.type === 'case') {
      const slot = slots[row.slotIndices[0]];
      const display = row.showOutlineChildren
        ? {
          primary: row.testCase.refId?.trim() || `#${row.testCase.id}`,
          secondary: row.testCase.title?.trim() || 'Unknown case',
        }
        : formatAssignmentSlotDisplay(slot, row.testCase, outlineRowsByCaseId);
      const assignedJobIndex = !row.showOutlineChildren
        ? findLayoutSlotJobIndex(
          layout,
          slot,
          outlineRowCountByCase,
          outlineSelectionList,
        )
        : null;
      const assignedJobName = assignedJobIndex != null
        ? layout.jobs[assignedJobIndex]?.name.trim()
        : null;

      return (
        <div
          className="flex h-full items-start gap-2 rounded py-1 transition-colors hover:bg-[var(--canvas-soft)]"
          style={{ ...style, paddingLeft: `${32 + row.depth * 16}px`, paddingRight: '8px' }}
        >
          {row.showOutlineChildren && (
            <button
              type="button"
              onClick={() => onToggleCaseExpanded(row.testCase.id)}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              aria-label={`${row.outlineExpanded ? 'Collapse' : 'Expand'} rows for ${row.testCase.refId}`}
              data-testid={`execution-layout-case-${row.testCase.id}-toggle`}
            >
              <span className={`inline-block transition-transform ${row.outlineExpanded ? 'rotate-90' : ''}`}>›</span>
            </button>
          )}
          <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 rounded border-[var(--hairline)]"
              checked={fullySelected}
              ref={(element) => { if (element) element.indeterminate = partiallySelected; }}
              onChange={(event) => onToggleRow(index, row, (event.nativeEvent as MouseEvent).shiftKey)}
              data-testid={row.showOutlineChildren
                ? `execution-layout-case-${row.testCase.id}-checkbox`
                : `execution-layout-slot-${executionLayoutSlotKey(slot)}`}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <TestCaseRefTitle
                reference={display.primary}
                title={display.secondary}
                titleLines={3}
                titleClassName="text-sm text-[var(--ink)]"
              />
              {row.showOutlineChildren && (
                <span className="text-xs text-[var(--muted-foreground)]">
                  {row.slotIndices.filter((slotIndex) =>
                    selectedKeys.has(executionLayoutSlotKey(slots[slotIndex])),
                  ).length}/{row.slotIndices.length} scenarios
                </span>
              )}
              {!row.showOutlineChildren && showAssignedJob && (
                <span className="text-xs text-[var(--muted-foreground)]">
                  {assignedJobName ? `Assigned to ${assignedJobName}` : 'Unassigned'}
                </span>
              )}
            </span>
          </label>
        </div>
      );
    }

    const display = formatAssignmentSlotDisplay(row.slot, row.testCase, outlineRowsByCaseId);
    const assignedJobIndex = findLayoutSlotJobIndex(
      layout,
      row.slot,
      outlineRowCountByCase,
      outlineSelectionList,
    );
    const assignedJobName = assignedJobIndex != null
      ? layout.jobs[assignedJobIndex]?.name.trim()
      : null;

    return (
      <div
        className="h-full border-b border-[var(--hairline)]/60 bg-[var(--surface-card)] px-3 py-1.5"
        style={{ ...style, paddingLeft: `${48 + row.depth * 16}px` }}
      >
        <label className="flex h-full items-start gap-2 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            className="mt-0.5 rounded border-[var(--hairline)]"
            checked={selectedKeys.has(executionLayoutSlotKey(row.slot))}
            onChange={(event) => onToggleRow(index, row, (event.nativeEvent as MouseEvent).shiftKey)}
            data-testid={`execution-layout-slot-${executionLayoutSlotKey(row.slot)}`}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <TestCaseRefTitle
              reference={display.primary}
              title={display.secondary}
              titleLines={3}
              titleClassName="text-sm text-[var(--ink)]"
            />
            {display.detail ? (
              <span className="line-clamp-1 text-xs text-[var(--muted-foreground)]">
                {display.detail}
              </span>
            ) : null}
            {showAssignedJob && (
              <span className="text-xs text-[var(--muted-foreground)]">
                {assignedJobName ? `Assigned to ${assignedJobName}` : 'Unassigned'}
              </span>
            )}
          </span>
        </label>
      </div>
    );
  };

  if (!rows.length && slots.length > 0) {
    return (
      <div
        className={cn(
          'flex min-h-48 items-center justify-center rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-6 text-center text-sm text-[var(--muted-foreground)]',
          className,
        )}
        data-testid="execution-layout-assignment-list"
      >
        Folder structure is unavailable for these scenarios. Check that folders are loaded for this suite.
      </div>
    );
  }

  return (
    <VirtualizedScrollList
      count={rows.length}
      estimateSize={(index) => rowHeight(rows[index])}
      className={cn(
        'overflow-y-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1',
        className,
      )}
      testId="execution-layout-assignment-list"
      virtualListTestId="execution-layout-assignment-virtual-list"
      getItemKey={(index) => rows[index].key}
      renderRow={renderRow}
    />
  );
}

export function useAssignmentTreeExpansion(
  folders: Folder[],
  slots: LayoutSelectionSlot[],
  testCaseById: Map<number, TestCase>,
  open: boolean,
) {
  const [expandedFolders, setExpandedFolders] = useState<Set<number>>(new Set());
  const [expandedCases, setExpandedCases] = useState<Set<number>>(new Set());
  const expansionInitialized = useRef(false);

  useEffect(() => {
    if (!open) {
      expansionInitialized.current = false;
      return;
    }
    if (!slots.length) return;
    if (expansionInitialized.current) return;

    setExpandedFolders(collectDefaultExpandedAssignmentFolders(folders, slots, testCaseById));
    setExpandedCases(collectDefaultExpandedAssignmentCases(slots));
    expansionInitialized.current = true;
  }, [open, folders, slots, testCaseById]);

  const toggleFolderExpanded = (folderId: number) => {
    setExpandedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const toggleCaseExpanded = (testCaseId: number) => {
    setExpandedCases((current) => {
      const next = new Set(current);
      if (next.has(testCaseId)) next.delete(testCaseId);
      else next.add(testCaseId);
      return next;
    });
  };

  return {
    expandedFolders,
    expandedCases,
    toggleFolderExpanded,
    toggleCaseExpanded,
  };
}
