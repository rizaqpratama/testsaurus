'use client';

import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ExecutionLayoutAssignmentDialog from './ExecutionLayoutAssignmentDialog';
import type { TestCaseFilterValue } from '@/components/test-cases/hooks/useTestCaseFilter';
import type { TestCase } from '@/types';
import { assignLayoutSlotsToJob, buildDefaultExecutionLayout } from '@/types';

const folders = [{ id: 1, name: 'Regression', parentId: null }] as const;

const testCases: TestCase[] = [
  { id: 10, refId: 'POC-1', title: 'Smoke login', folderId: 1, content: 'Scenario: Smoke login' } as TestCase,
  { id: 20, refId: 'POC-2', title: 'Checkout', folderId: 1, content: 'Scenario: Checkout' } as TestCase,
  { id: 30, refId: 'POC-3', title: 'Payment', folderId: 1, content: 'Scenario: Payment' } as TestCase,
];

const filterState = {
  draft: { q: '', status: [], priority: [], coverage: [], tags: [], metadata: [] },
  setDraft: vi.fn(),
  applied: null as TestCaseFilterValue | null,
  apply: vi.fn(),
  clear: vi.fn(),
  results: null as TestCase[] | null,
  loading: false,
  loadedCount: 0,
  total: 0,
  error: '',
  capped: false,
};

vi.mock('@/components/test-cases/hooks/useTestCaseFilter', () => ({
  useTestCaseFilter: () => filterState,
}));

vi.mock('@/components/test-cases/TestCaseFilterPanel', () => ({
  default: () => <div data-testid="execution-layout-assignment-filter-panel" />,
}));

vi.mock('@/components/test-cases/TestCaseSortControl', () => ({
  default: () => null,
  DEFAULT_TEST_CASE_SORT: { sortBy: 'sequence', sortDir: 'asc' },
}));

vi.mock('./ExecutionLayoutAssignmentVirtualList', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ExecutionLayoutAssignmentVirtualList')>();
  return {
    ...actual,
    default: ({ slots, onToggleRow }: {
      slots: Array<{ testCaseId: number; outlineIdx: number | null }>;
      onToggleRow: (
        index: number,
        row: { type: 'slot'; slot: { testCaseId: number; outlineIdx: number | null }; slotIndex: number },
        shiftKey: boolean,
      ) => void;
    }) => (
      <div data-testid="execution-layout-assignment-list">
        {slots.map((slot, index) => (
          <input
            key={`${slot.testCaseId}:${slot.outlineIdx ?? 'scenario'}`}
            type="checkbox"
            data-testid={`execution-layout-slot-${slot.testCaseId}:${slot.outlineIdx ?? 'scenario'}`}
            onChange={(event) => onToggleRow(
              index,
              { type: 'slot', slot, slotIndex: index },
              (event.nativeEvent as MouseEvent).shiftKey,
            )}
          />
        ))}
      </div>
    ),
  };
});

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  DialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}));

vi.mock('@/components/ui/Select', () => ({
  Select: ({ value, onValueChange, children }: any) => {
    const isFilterSelect = value === 'unassigned' || value === 'assigned-to-job' || value === 'all';
    return (
      <div data-value={value} data-testid={isFilterSelect ? 'mock-filter-select' : 'mock-job-select'}>
        {children}
        {!isFilterSelect && (
          <>
            <button type="button" data-testid="mock-select-job-0" onClick={() => onValueChange?.('0')}>pick job 1</button>
            <button type="button" data-testid="mock-select-job-1" onClick={() => onValueChange?.('1')}>pick job 2</button>
          </>
        )}
        {isFilterSelect && (
          <>
            <button type="button" data-testid="mock-select-filter-assigned" onClick={() => onValueChange?.('assigned-to-job')}>show assigned</button>
            <button type="button" data-testid="mock-select-filter-all" onClick={() => onValueChange?.('all')}>show all</button>
            <button type="button" data-testid="mock-select-filter-unassigned" onClick={() => onValueChange?.('unassigned')}>show unassigned</button>
          </>
        )}
      </div>
    );
  },
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ value, children }: any) => <span data-value={value}>{children}</span>,
}));

const counts = { 10: 0, 20: 0, 30: 0 };

const twoJobLayout = () => {
  const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
  layout.jobs.push({ name: 'Job 2', phase: 'P2', env: layout.jobs[0].env, assignments: [] });
  return layout;
};

const onJobOne = (caseIds: number[]) => assignLayoutSlotsToJob(
  twoJobLayout(),
  0,
  caseIds.map((testCaseId) => ({ testCaseId, outlineIdx: null })),
  counts,
  [],
);

const baseProps = {
  open: true,
  onOpenChange: vi.fn(),
  projectId: 5,
  folders: folders as any,
  testCases,
  outlineSelections: {},
  outlineRowCountByCase: counts,
  initialJobIndex: 0,
};

afterEach(() => {
  filterState.applied = null;
  filterState.results = null;
  baseProps.onOpenChange.mockClear();
  cleanup();
});

const checkSlot = (testCaseId: number, outlineIdx: number | null = null) =>
  fireEvent.click(screen.getByTestId(`execution-layout-slot-${testCaseId}:${outlineIdx ?? 'scenario'}`));

describe('ExecutionLayoutAssignmentDialog', () => {
  it('opens on all scenarios with the bulk actions always visible', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={onJobOne([10])} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    expect(screen.getByTestId('mock-filter-select').getAttribute('data-value')).toBe('all');
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toBe('Assign/Move (0)');
    expect(screen.getByTestId('execution-layout-unassign-selected').textContent).toBe('Unassign (0)');
    expect(screen.getByTestId('execution-layout-slot-10:scenario')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-slot-20:scenario')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-assignment-visible-count').textContent).toBe('3 scenarios shown');
  });

  it('hides scenarios already assigned when showing unassigned only', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={onJobOne([10])} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    fireEvent.click(screen.getByTestId('mock-select-filter-unassigned'));

    expect(screen.queryByTestId('execution-layout-slot-10:scenario')).toBeNull();
    expect(screen.getByTestId('execution-layout-slot-20:scenario')).toBeTruthy();
  });

  it('stages a move to another job and only calls onChange on save', () => {
    const onChange = vi.fn();
    const onSaved = vi.fn();
    const layout = onJobOne([10, 20, 30]);
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={layout} onChange={onChange} onSaved={onSaved} selectedTestCaseIds={[10, 20, 30]} />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-select-all-visible'));
    fireEvent.click(screen.getByTestId('mock-select-job-1'));
    fireEvent.click(screen.getByTestId('execution-layout-assign-selected'));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('execution-layout-assignment-summary').textContent).toBe('3 moved Job 1 → Job 2');

    fireEvent.click(screen.getByTestId('execution-layout-assignment-save'));

    expect(onChange).toHaveBeenCalledTimes(1);
    const saved = onChange.mock.calls[0][0];
    expect(saved.jobs[0].assignments).toEqual([]);
    expect(saved.jobs[1].assignments.map((a: any) => a.testCaseId).sort()).toEqual([10, 20, 30]);
    expect(onSaved).toHaveBeenCalledWith('3 moved Job 1 → Job 2');
    expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
  });

  it('assigns unassigned scenarios without a filter change', () => {
    const onChange = vi.fn();
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={onChange} selectedTestCaseIds={[10, 20]} />,
    );

    checkSlot(10);
    fireEvent.click(screen.getByTestId('execution-layout-assign-selected'));
    fireEvent.click(screen.getByTestId('execution-layout-assignment-save'));

    expect(onChange.mock.calls[0][0].jobs[0].assignments).toEqual([{ testCaseId: 10 }]);
  });

  it('unassigns from whichever job holds the scenario', () => {
    const onChange = vi.fn();
    const layout = assignLayoutSlotsToJob(onJobOne([10]), 1, [{ testCaseId: 20, outlineIdx: null }], counts, []);
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={layout} onChange={onChange} selectedTestCaseIds={[10, 20]} />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-select-all-visible'));
    fireEvent.click(screen.getByTestId('execution-layout-unassign-selected'));
    expect(screen.getByTestId('execution-layout-assignment-summary').textContent).toBe('2 unassigned');
    fireEvent.click(screen.getByTestId('execution-layout-assignment-save'));

    const saved = onChange.mock.calls[0][0];
    expect(saved.jobs[0].assignments).toEqual([]);
    expect(saved.jobs[1].assignments).toEqual([]);
  });

  it('discards staged changes on cancel after confirming', () => {
    const onChange = vi.fn();
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={onChange} selectedTestCaseIds={[10, 20]} />,
    );

    checkSlot(10);
    fireEvent.click(screen.getByTestId('execution-layout-assign-selected'));
    fireEvent.click(screen.getByTestId('execution-layout-assignment-cancel'));

    expect(baseProps.onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByText('Discard staged changes?')).toBeTruthy();

    fireEvent.click(screen.getByText('Discard'));

    expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes straight away on cancel when nothing is staged', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={vi.fn()} selectedTestCaseIds={[10, 20]} />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-assignment-cancel'));

    expect(baseProps.onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByText('Discard staged changes?')).toBeNull();
  });

  it('moves a single Examples row on its own', () => {
    const onChange = vi.fn();
    const outlineContent = 'Scenario Outline: Login <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |';
    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        testCases={[{ id: 10, refId: 'POC-1', title: 'Login', folderId: 1, content: outlineContent } as TestCase]}
        outlineRowCountByCase={{ 10: 2 }}
        layout={assignLayoutSlotsToJob(twoJobLayout(), 0, [{ testCaseId: 10, outlineIdx: 0 }, { testCaseId: 10, outlineIdx: 1 }], { 10: 2 }, [])}
        onChange={onChange}
        selectedTestCaseIds={[10]}
      />,
    );

    checkSlot(10, 1);
    fireEvent.click(screen.getByTestId('mock-select-job-1'));
    fireEvent.click(screen.getByTestId('execution-layout-assign-selected'));
    fireEvent.click(screen.getByTestId('execution-layout-assignment-save'));

    const saved = onChange.mock.calls[0][0];
    expect(saved.jobs[0].assignments).toEqual([{ testCaseId: 10, rowIndexes: [0] }]);
    expect(saved.jobs[1].assignments).toEqual([{ testCaseId: 10, rowIndexes: [1] }]);
  });

  it('supports shift-click range selection', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    checkSlot(10);
    fireEvent.click(screen.getByTestId('execution-layout-slot-30:scenario'), { shiftKey: true });
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign/Move (3)');
  });

  it('clears the selection when the show filter changes', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    checkSlot(10);
    checkSlot(20);
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign/Move (2)');

    fireEvent.click(screen.getByTestId('mock-select-filter-unassigned'));
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign/Move (0)');
    expect(screen.getByTestId('execution-layout-assignment-visible-count').textContent).not.toContain('selected');
  });

  it('scopes staged selection to the search filter', () => {
    const layout = twoJobLayout();
    const { rerender } = render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={layout} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    checkSlot(10);
    checkSlot(20);
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign/Move (2)');

    filterState.applied = filterState.draft;
    filterState.results = [testCases[0]];
    rerender(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={layout} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    expect(screen.getByTestId('execution-layout-assignment-visible-count').textContent).toBe('1 scenario shown · 1 selected');
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign/Move (1)');
  });

  it('offers recovery actions in the empty state', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={onJobOne([10, 20, 30])} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    fireEvent.click(screen.getByTestId('mock-select-filter-unassigned'));
    expect(screen.getByTestId('execution-layout-assignment-list').textContent)
      .toContain('Every selected scenario is already assigned to a job.');

    fireEvent.click(screen.getByTestId('execution-layout-show-all-scenarios'));
    expect(screen.getByTestId('execution-layout-slot-10:scenario')).toBeTruthy();
  });

  it('reports search-filter emptiness without claiming assignment coverage', () => {
    filterState.applied = filterState.draft;
    filterState.results = [];
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={vi.fn()} selectedTestCaseIds={[10, 20, 30]} />,
    );

    expect(screen.getByTestId('execution-layout-assignment-list').textContent)
      .toContain('No scenarios match the current search filter.');
    const clearCallsBefore = filterState.clear.mock.calls.length;
    fireEvent.click(screen.getByTestId('execution-layout-clear-search-filter'));
    expect(filterState.clear.mock.calls.length).toBe(clearCallsBefore + 1);
  });

  it('renders explorer-style filter controls', () => {
    render(
      <ExecutionLayoutAssignmentDialog {...baseProps} layout={twoJobLayout()} onChange={vi.fn()} selectedTestCaseIds={[10, 20]} />,
    );

    expect(screen.getByTestId('execution-layout-assignment-filter-panel')).toBeTruthy();
  });
});
