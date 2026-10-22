import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TestCaseExplorerShell from './TestCaseExplorerShell';
import { EMPTY_FILTER, type UseTestCaseFilterResult } from './hooks/useTestCaseFilter';
import { DEFAULT_TEST_CASE_SORT } from './TestCaseSortControl';

afterEach(cleanup);

function makeFilter(): UseTestCaseFilterResult {
  return { draft: EMPTY_FILTER, setDraft: vi.fn(), applied: null, apply: vi.fn(), clear: vi.fn(),
    results: null, loading: false, loadedCount: 0, total: 0, error: '', capped: false };
}

describe('Shared explorer filter card', () => {
  it('keeps the original card, header, controls and project-scoped Search action', () => {
    const filter = makeFilter();
    render(<TestCaseExplorerShell projectId={1} sort={DEFAULT_TEST_CASE_SORT} onSortChange={vi.fn()} filter={filter}>
      <p>Explorer results</p>
    </TestCaseExplorerShell>);
    const card = screen.getByText('Search & Filter').closest<HTMLElement>('[data-slot="test-case-filter-card"]')!;
    expect(card.className).toContain('bg-[var(--surface-card)]');
    expect(card.className).toContain('rounded-[var(--rounded-lg)]');
    expect(within(card).getByRole('textbox', { name: 'Search test cases' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Basic Filter' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Advanced Filter' })).toBeTruthy();
    const search = within(card).getByRole('button', { name: 'Search' });
    expect(search.getAttribute('title')).toBe('Load every test case in this project');
    fireEvent.click(search);
    expect(filter.apply).toHaveBeenCalledOnce();
    expect(screen.getByText('Explorer results').closest('[data-slot="test-case-filter-card"]')).toBeNull();
  });

  it('preserves compact header sorting and loading feedback', () => {
    const filter = { ...makeFilter(), loading: true, loadedCount: 20, total: 100 };
    render(<TestCaseExplorerShell projectId={1} sort={DEFAULT_TEST_CASE_SORT} onSortChange={vi.fn()} filter={filter} variant="compact" />);
    const card = screen.getByText('Search & filter').closest<HTMLElement>('[data-slot="test-case-filter-card"]')!;
    expect(within(card).getByRole('combobox', { name: 'Sort test cases by' })).toBeTruthy();
    expect(within(card).getByText('Loading matches… 20 of 100')).toBeTruthy();
    expect((within(card).getByRole('button', { name: 'Search' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
