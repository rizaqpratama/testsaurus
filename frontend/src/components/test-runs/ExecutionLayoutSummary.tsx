'use client';

import type { LayoutAssignmentSummary } from '@/types';

interface Props {
  summary: LayoutAssignmentSummary;
}

export default function ExecutionLayoutSummary({ summary }: Props) {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]"
      data-testid="execution-layout-summary"
    >
      <span>
        <strong className="font-semibold text-[var(--ink)]">{summary.selectedSlotCount}</strong>
        {' '}selected
      </span>
      <span>
        <strong className="font-semibold text-[var(--ink)]">{summary.assignedSlotCount}</strong>
        {' '}assigned
      </span>
      <span data-testid="execution-layout-unassigned-count">
        <strong className={`font-semibold ${summary.unassignedSlotCount ? 'text-[var(--destructive)]' : 'text-[var(--ink)]'}`}>
          {summary.unassignedSlotCount}
        </strong>
        {' '}unassigned
      </span>
    </div>
  );
}
