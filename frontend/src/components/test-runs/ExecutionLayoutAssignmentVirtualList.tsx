'use client';

import type { CSSProperties } from 'react';
import type { ExecutionLayout, LayoutSelectionSlot, TestCase } from '@/types';
import { findLayoutSlotJobIndex, formatLayoutSlotLabel } from '@/types';
import { executionLayoutSlotKey } from '@/lib/execution-layout-assignment';
import VirtualizedScrollList from '@/components/ui/VirtualizedScrollList';

const ROW_HEIGHT = 56;

interface Props {
  slots: LayoutSelectionSlot[];
  layout: ExecutionLayout;
  testCaseById: Map<number, TestCase>;
  outlineRowCountByCase: Record<number, number>;
  outlineSelectionList: Array<{ testCaseId: number; rowIndexes: number[] }>;
  selectedKeys: Set<string>;
  showAssignedJob: boolean;
  onToggleSlot: (index: number, slot: LayoutSelectionSlot, shiftKey: boolean) => void;
}

export default function ExecutionLayoutAssignmentVirtualList({
  slots,
  layout,
  testCaseById,
  outlineRowCountByCase,
  outlineSelectionList,
  selectedKeys,
  showAssignedJob,
  onToggleSlot,
}: Props) {
  const renderRow = (index: number, style: CSSProperties) => {
    const slot = slots[index];
    const testCase = testCaseById.get(slot.testCaseId);
    const key = executionLayoutSlotKey(slot);
    const assignedJobIndex = findLayoutSlotJobIndex(
      layout,
      slot,
      outlineRowCountByCase,
      outlineSelectionList,
    );
    const assignedJobName = assignedJobIndex != null
      ? layout.jobs[assignedJobIndex]?.name.trim()
      : null;

    return (
      <div
        className="h-full border-b border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2"
        style={style}
      >
        <label className="flex h-full items-start gap-2 text-sm text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={selectedKeys.has(key)}
            onChange={(event) => onToggleSlot(index, slot, (event.nativeEvent as MouseEvent).shiftKey)}
            data-testid={`execution-layout-slot-${key}`}
          />
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-mono text-xs text-[var(--ink)]">
              {formatLayoutSlotLabel(slot, testCase?.refId)}
            </span>
            <span className="line-clamp-1 text-xs text-[var(--muted-foreground)]">
              {testCase?.title ?? 'Unknown case'}
            </span>
            {assignedJobName && showAssignedJob && (
              <span className="text-xs text-[var(--muted-foreground)]">Assigned to {assignedJobName}</span>
            )}
          </span>
        </label>
      </div>
    );
  };

  return (
    <VirtualizedScrollList
      count={slots.length}
      estimateSize={ROW_HEIGHT}
      className="max-h-80 overflow-y-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)]"
      testId="execution-layout-assignment-list"
      virtualListTestId="execution-layout-assignment-virtual-list"
      getItemKey={(index) => executionLayoutSlotKey(slots[index])}
      renderRow={renderRow}
    />
  );
}
