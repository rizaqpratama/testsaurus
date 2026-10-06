import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import TestCaseSelectionExplorer from './TestCaseSelectionExplorer';

const { filterState } = vi.hoisted(() => ({
  filterState: {
    draft: { q: '', status: [], priority: [], coverage: [], tags: [], metadata: [] },
    setDraft: vi.fn(),
    apply: vi.fn(),
    clear: vi.fn(),
    applied: null as any,
    results: null as any,
    loading: false,
    loadedCount: 0,
    total: 0,
    error: '',
    capped: false,
  },
}));

vi.mock('./hooks/useTestCaseFilter', () => ({ useTestCaseFilter: () => filterState }));
vi.mock('./TestCaseFilterPanel', () => ({
  default: ({ onApply }: any) => <button data-testid="shared-filter-apply" onClick={onApply}>search</button>,
}));
vi.mock('./TestCaseSortControl', () => ({
  DEFAULT_TEST_CASE_SORT: { sortBy: 'sequence', sortDir: 'asc' },
  default: () => <div data-testid="shared-sort" />,
}));
vi.mock('@/components/test-runs/TestCaseSelector', () => ({
  default: ({ testCases, onChange, hideFilters, planRoutingIndex }: any) => (
    <div>
      <span data-testid="visible-ids">{testCases.map((testCase: any) => testCase.id).join(',')}</span>
      <span data-testid="legacy-filters-hidden">{String(hideFilters)}</span>
      <span data-testid="routing-previewable">{String(planRoutingIndex?.previewable ?? 'none')}</span>
      <button onClick={() => onChange(testCases.map((testCase: any) => testCase.id))}>pick visible</button>
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  filterState.applied = null;
  filterState.results = null;
  vi.clearAllMocks();
});

const props = {
  projectId: 7,
  folders: [{ id: 1, name: 'Auth', parentId: null }],
  testCases: [
    { id: 11, refId: 'POC-1', title: 'Login', folderId: 1, tags: [{ id: 10, name: 'smoke', color: 'red' }] },
    { id: 22, refId: 'POC-2', title: 'Logout', folderId: 1, tags: [{ id: 20, name: 'other', color: 'blue' }] },
  ],
  selected: [],
  onChange: vi.fn(),
} as any;

const previewableIndex = {
  previewable: true,
  branchName: 'master',
  requestedBranch: 'main',
  routesByTagId: {
    10: [{ phase: 'P0', name: 'Smoke' }],
  },
} as const;

describe('TestCaseSelectionExplorer', () => {
  it('uses the shared explorer filter and sort controls', () => {
    render(<TestCaseSelectionExplorer {...props} />);
    fireEvent.click(screen.getByTestId('shared-filter-apply'));
    expect(filterState.apply).toHaveBeenCalled();
    expect(screen.getByTestId('shared-sort')).toBeTruthy();
    expect(screen.getByTestId('legacy-filters-hidden').textContent).toBe('true');
  });

  it('limits project-wide filter results to the consumer scope', () => {
    filterState.applied = { ...filterState.draft, q: 'log' };
    filterState.results = [
      { id: 22, title: 'Logout', folderId: 1 },
      { id: 99, title: 'Other suite', folderId: 9 },
    ];
    render(<TestCaseSelectionExplorer {...props} />);
    expect(screen.getByTestId('visible-ids').textContent).toBe('22');
  });

  it('removes excluded cases before folder or select-all behavior can see them', () => {
    render(<TestCaseSelectionExplorer {...props} excludedIds={[22]} />);
    fireEvent.click(screen.getByRole('button', { name: 'pick visible' }));
    expect(props.onChange).toHaveBeenCalledWith([11]);
  });

  it('shows opaque routing note for jobs without routing tags', () => {
    render(<TestCaseSelectionExplorer {...props} planRoutingIndex={{ previewable: false }} />);
    expect(screen.getByTestId('plan-routing-opaque-note')).toBeTruthy();
    expect(screen.queryByTestId('plan-routing-filter-chips')).toBeNull();
  });

  it('filters visible cases with routing chips', () => {
    render(<TestCaseSelectionExplorer {...props} planRoutingIndex={previewableIndex} />);
    expect(screen.getByTestId('plan-routing-filter-in-plan')).toBeTruthy();
    expect(screen.getByTestId('visible-ids').textContent).toBe('11,22');

    fireEvent.click(screen.getByTestId('plan-routing-filter-in-plan'));
    expect(screen.getByTestId('visible-ids').textContent).toBe('11');

    fireEvent.click(screen.getByTestId('plan-routing-filter-not-in-plan'));
    expect(screen.getByTestId('visible-ids').textContent).toBe('22');
  });
});
