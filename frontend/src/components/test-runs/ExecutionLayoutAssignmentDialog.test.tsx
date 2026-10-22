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
      <div data-value={value} data-testid="mock-select">
        {children}
        <button type="button" data-testid="mock-select-job-1" onClick={() => onValueChange?.('1')}>pick job 2</button>
        {isFilterSelect && value !== 'assigned-to-job' && (
          <button type="button" data-testid="mock-select-filter-assigned" onClick={() => onValueChange?.('assigned-to-job')}>show assigned</button>
        )}
        {isFilterSelect && value !== 'all' && (
          <button type="button" data-testid="mock-select-filter-all" onClick={() => onValueChange?.('all')}>show all</button>
        )}
        {isFilterSelect && value !== 'unassigned' && (
          <button type="button" data-testid="mock-select-filter-unassigned" onClick={() => onValueChange?.('unassigned')}>show unassigned</button>
        )}
      </div>
    );
  },
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ value, children }: any) => <span data-value={value}>{children}</span>,
}));

const baseProps = {
  open: true,
  onOpenChange: vi.fn(),
  projectId: 5,
  folders: folders as any,
  testCases,
  outlineSelections: {},
  outlineRowCountByCase: { 10: 0, 20: 0, 30: 0 },
  initialJobIndex: 0,
};

afterEach(() => {
  filterState.applied = null;
  filterState.results = null;
  cleanup();
});

describe('ExecutionLayoutAssignmentDialog', () => {
  it('hides scenarios already assigned to job 1 when picking for job 2', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    layout.jobs.push({
      name: 'Job 2',
      phase: 'P2',
      env: layout.jobs[0].env,
      assignments: [],
    });
    const assigned = assignLayoutSlotsToJob(
      layout,
      0,
      [{ testCaseId: 10, outlineIdx: null }],
      { 10: 0, 20: 0, 30: 0 },
      [],
    );

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={assigned}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
        initialJobIndex={1}
      />,
    );

    expect(screen.queryByTestId('execution-layout-slot-10:scenario')).toBeNull();
    expect(screen.getByTestId('execution-layout-slot-20:scenario')).toBeTruthy();
  });

  it('assigns selected unassigned scenarios to the active job', () => {
    const onChange = vi.fn();
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={onChange}
        selectedTestCaseIds={[10, 20]}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-slot-10:scenario'));
    fireEvent.click(screen.getByTestId('execution-layout-assign-selected'));
    expect(onChange).toHaveBeenCalled();
  });

  it('selects all visible scenarios for bulk assign', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-select-all-visible'));
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (3)');
  });

  it('supports shift-click range selection', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-slot-10:scenario'));
    fireEvent.click(screen.getByTestId('execution-layout-slot-30:scenario'), { shiftKey: true });
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (3)');
  });

  it('clears checkbox staging when the show filter changes', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-slot-10:scenario'));
    fireEvent.click(screen.getByTestId('execution-layout-slot-20:scenario'));
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (2)');

    fireEvent.click(screen.getByTestId('mock-select-filter-all'));
    expect(screen.queryByTestId('execution-layout-assign-selected')).toBeNull();
    expect(screen.getByTestId('execution-layout-assignment-visible-count').textContent).not.toContain('selected');

    fireEvent.click(screen.getByTestId('mock-select-filter-unassigned'));
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (0)');
  });

  it('scopes staged selection to the search filter', () => {
    filterState.applied = null;
    filterState.results = null;
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    const { rerender } = render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    fireEvent.click(screen.getByTestId('execution-layout-slot-10:scenario'));
    fireEvent.click(screen.getByTestId('execution-layout-slot-20:scenario'));
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (2)');

    filterState.applied = filterState.draft;
    filterState.results = [testCases[0]];
    rerender(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-visible-count').textContent).toBe('1 scenario shown · 1 selected');
    expect(screen.getByTestId('execution-layout-assign-selected').textContent).toContain('Assign selected (1)');
  });

  it('adjusts the scope helper and bulk labels per show filter', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-scope-helper').textContent).toContain('assignment to');
    expect(screen.getByTestId('execution-layout-assign-visible').textContent).toBe('Assign all 3 shown');
    expect(screen.queryByTestId('execution-layout-remove-visible')).toBeNull();

    fireEvent.click(screen.getByTestId('mock-select-filter-assigned'));
    expect(screen.queryByTestId('execution-layout-assign-selected')).toBeNull();
    expect(screen.getByTestId('execution-layout-remove-selected')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-assignment-scope-helper').textContent).toContain('removal from');
    const removeVisible = screen.getByTestId('execution-layout-remove-visible') as HTMLButtonElement;
    expect(removeVisible.disabled).toBe(true);
    expect(removeVisible.textContent).toBe('Remove all 0 shown');

    fireEvent.click(screen.getByTestId('mock-select-filter-all'));
    expect(screen.getByTestId('execution-layout-assignment-scope-helper').textContent).toContain('Browse');
    expect(screen.queryByTestId('execution-layout-assign-selected')).toBeNull();
    expect(screen.queryByTestId('execution-layout-remove-selected')).toBeNull();
  });

  it('offers recovery actions in the empty state', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    const assigned = assignLayoutSlotsToJob(
      layout,
      0,
      [{ testCaseId: 10, outlineIdx: null }, { testCaseId: 20, outlineIdx: null }, { testCaseId: 30, outlineIdx: null }],
      { 10: 0, 20: 0, 30: 0 },
      [],
    );

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={assigned}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );
    expect(screen.getByTestId('execution-layout-assignment-list').textContent)
      .toContain('Every selected scenario is already assigned to a job.');

    fireEvent.click(screen.getByTestId('execution-layout-show-all-scenarios'));
    expect(screen.getByTestId('mock-select-filter-unassigned')).toBeTruthy();
    expect(screen.getByTestId('execution-layout-slot-10:scenario')).toBeTruthy();
  });

  it('reports search-filter emptiness without claiming assignment coverage', () => {
    filterState.applied = filterState.draft;
    filterState.results = [];
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');

    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20, 30]}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-list').textContent)
      .toContain('No scenarios match the current search filter.');
    expect(screen.getByTestId('execution-layout-clear-search-filter')).toBeTruthy();

    const clearCallsBefore = filterState.clear.mock.calls.length;
    fireEvent.click(screen.getByTestId('execution-layout-clear-search-filter'));
    expect(filterState.clear.mock.calls.length).toBe(clearCallsBefore + 1);
  });

  it('renders explorer-style filter controls', () => {
    const layout = buildDefaultExecutionLayout('5', 'api', 'run-plan');
    render(
      <ExecutionLayoutAssignmentDialog
        {...baseProps}
        layout={layout}
        onChange={vi.fn()}
        selectedTestCaseIds={[10, 20]}
      />,
    );

    expect(screen.getByTestId('execution-layout-assignment-filter-panel')).toBeTruthy();
  });
});
