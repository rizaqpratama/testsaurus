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
vi.mock('./TestCaseSelectionTree', () => ({
  default: ({ filteredTestCases, knownTestCases, selected, onChange }: any) => (
    <div>
      <span data-testid="visible-ids">{filteredTestCases?.map((testCase: any) => testCase.id).join(',') ?? 'lazy'}</span>
      <span data-testid="known-membership">{JSON.stringify(knownTestCases)}</span>
      <span data-testid="selected-ids">{selected.join(',')}</span>
      <button onClick={() => onChange(filteredTestCases?.map((testCase: any) => testCase.id) ?? [])}>pick visible</button>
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
  counts: { 1: 2 },
  selected: [],
  onChange: vi.fn(),
} as any;

describe('TestCaseSelectionExplorer', () => {
  it('forwards known folder membership and selected IDs without populating browsing results', () => {
    const knownTestCases = [{ id: 11, folderId: 1 }];
    render(<TestCaseSelectionExplorer {...props} selected={[11]} knownTestCases={knownTestCases} />);
    expect(screen.getByTestId('known-membership').textContent).toBe(JSON.stringify(knownTestCases));
    expect(screen.getByTestId('selected-ids').textContent).toBe('11');
    expect(screen.getByTestId('visible-ids').textContent).toBe('lazy');
  });

  it('uses the shared explorer filter and sort controls', () => {
    render(<TestCaseSelectionExplorer {...props} />);
    fireEvent.click(screen.getByTestId('shared-filter-apply'));
    expect(filterState.apply).toHaveBeenCalled();
    expect(screen.getByTestId('shared-sort')).toBeTruthy();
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
    filterState.applied = { ...filterState.draft, q: 'log' };
    filterState.results = [
      { id: 11, title: 'Login', folderId: 1 },
      { id: 22, title: 'Logout', folderId: 1 },
    ];
    render(<TestCaseSelectionExplorer {...props} excludedIds={[22]} />);
    fireEvent.click(screen.getByRole('button', { name: 'pick visible' }));
    expect(props.onChange).toHaveBeenCalledWith([11]);
  });
});
