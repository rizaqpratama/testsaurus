'use client';

import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import type { ExecutionLayout, LayoutSelectionSlot, TestCase } from '@/types';
import { findLayoutSlotJobIndex } from '@/types';
import {
  buildOutlineRowsByCaseId,
  executionLayoutSlotKey,
  formatAssignmentSlotDisplay,
} from '@/lib/execution-layout-assignment';
import VirtualizedScrollList from '@/components/ui/VirtualizedScrollList';
import { cn } from '@/lib/cn';

const ROW_HEIGHT = 64;

interface Props {
  className?: string;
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
  className,
  slots,
  layout,
  testCaseById,
  outlineRowCountByCase,
  outlineSelectionList,
  selectedKeys,
  showAssignedJob,
  onToggleSlot,
}: Props) {
  const outlineRowsByCaseId = useMemo(
    () => buildOutlineRowsByCaseId(testCaseById.values()),
    [testCaseById],
  );

  const renderRow = (index: number, style: CSSProperties) => {
    const slot = slots[index];
    const testCase = testCaseById.get(slot.testCaseId);
    const display = formatAssignmentSlotDisplay(slot, testCase, outlineRowsByCaseId);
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
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="shrink-0 font-mono text-xs text-[var(--muted-foreground)]">
                {display.primary}
              </span>
              <span className="min-w-0 truncate text-sm text-[var(--ink)]">
                {display.secondary}
              </span>
            </span>
            {display.detail ? (
              <span className="line-clamp-1 text-xs text-[var(--muted-foreground)]">
                {display.detail}
              </span>
            ) : null}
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
      className={cn(
        'min-h-48 max-h-80 overflow-y-auto rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)]',
        className,
      )}
      testId="execution-layout-assignment-list"
      virtualListTestId="execution-layout-assignment-virtual-list"
      getItemKey={(index) => executionLayoutSlotKey(slots[index])}
      renderRow={renderRow}
    />
  );
}
