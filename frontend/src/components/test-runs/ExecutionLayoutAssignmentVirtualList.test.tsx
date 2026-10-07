'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ExecutionLayoutAssignmentVirtualList from './ExecutionLayoutAssignmentVirtualList';
import { buildDefaultExecutionLayout } from '@/types';
import type { TestCase } from '@/types';

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 56,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({
      index,
      start: index * 56,
      size: 56,
      key: index,
    })),
  }),
}));

const testCases: TestCase[] = [
  { id: 10, refId: 'POC-1', title: 'Smoke login' } as TestCase,
];

afterEach(cleanup);

describe('ExecutionLayoutAssignmentVirtualList', () => {
  it('renders a virtualized list container for large slot sets', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    render(
      <ExecutionLayoutAssignmentVirtualList
        slots={[{ testCaseId: 10, outlineIdx: null }]}
        layout={layout}
        testCaseById={new Map([[10, testCases[0]]])}
        outlineRowCountByCase={{ 10: 0 }}
        outlineSelectionList={[]}
        selectedKeys={new Set()}
        showAssignedJob={false}
        onToggleSlot={vi.fn()}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-virtual-list')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-slot-10:scenario')).toBeTruthy();
  });
});
