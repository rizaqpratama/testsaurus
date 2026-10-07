'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, renderHook, act } from '@testing-library/react';
import ExecutionLayoutAssignmentVirtualList, {
  useAssignmentTreeExpansion,
} from './ExecutionLayoutAssignmentVirtualList';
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

const folders = [
  { id: 3, name: 'Api', parentId: null },
  { id: 5, name: 'Auto Resize VN', parentId: 3 },
] as const;

const testCases: TestCase[] = [
  { id: 10, refId: 'LP-1', title: 'Outline case', folderId: 5 } as TestCase,
  { id: 11, refId: 'LP-2', title: 'Simple case', folderId: 5 } as TestCase,
];

afterEach(cleanup);

describe('ExecutionLayoutAssignmentVirtualList', () => {
  it('renders folder rows and nested scenario slots', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    render(
      <ExecutionLayoutAssignmentVirtualList
        folders={folders as any}
        slots={[
          { testCaseId: 10, outlineIdx: 0 },
          { testCaseId: 10, outlineIdx: 1 },
          { testCaseId: 11, outlineIdx: null },
        ]}
        layout={layout}
        testCaseById={new Map(testCases.map((testCase) => [testCase.id, testCase]))}
        outlineRowCountByCase={{ 10: 2, 11: 0 }}
        outlineSelectionList={[{ testCaseId: 10, rowIndexes: [0, 1] }]}
        selectedKeys={new Set()}
        showAssignedJob={false}
        expandedFolders={new Set([3, 5])}
        expandedCases={new Set([10])}
        onToggleRow={vi.fn()}
        onToggleFolderExpanded={vi.fn()}
        onToggleCaseExpanded={vi.fn()}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-virtual-list')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-folder-3-toggle')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-folder-5-toggle')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-slot-11:scenario')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-slot-10:0')).toBeTruthy();
  });

  it('keeps folder collapse state when visible slot count changes', () => {
    const testCaseById = new Map(testCases.map((testCase) => [testCase.id, testCase]));
    const allSlots = [
      { testCaseId: 10, outlineIdx: 0 },
      { testCaseId: 10, outlineIdx: 1 },
      { testCaseId: 11, outlineIdx: null },
    ];

    const { result, rerender } = renderHook(
      ({ slots, open }) => useAssignmentTreeExpansion(folders as any, slots, testCaseById, open),
      { initialProps: { slots: allSlots, open: true } },
    );

    expect(result.current.expandedFolders.has(3)).toBe(true);

    act(() => {
      result.current.toggleFolderExpanded(3);
    });
    expect(result.current.expandedFolders.has(3)).toBe(false);

    rerender({ slots: allSlots.slice(0, 1), open: true });
    expect(result.current.expandedFolders.has(3)).toBe(false);
  });
});
