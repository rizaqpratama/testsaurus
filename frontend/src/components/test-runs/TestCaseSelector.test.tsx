import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useState } from 'react';
import TestCaseSelector from './TestCaseSelector';

afterEach(cleanup);

const folders = [
  { id: 1, name: 'Auth', parentId: null },
  { id: 2, name: 'Checkout', parentId: null },
  { id: 3, name: 'Api', parentId: null },
  { id: 4, name: 'Auto Resize', parentId: 3 },
  { id: 5, name: 'Auto Resize VN', parentId: 4 },
] as any;

const testCases = [
  { id: 11, refId: 'TC-11', title: 'Login success', folderId: 1, tags: [{ name: 'smoke' }] },
  { id: 12, refId: 'TC-12', title: 'Login failed', folderId: 1, tags: [{ name: 'regression' }] },
  { id: 21, refId: 'TC-21', title: 'Checkout pay', folderId: 2, tags: [{ name: 'smoke' }, { name: 'api' }] },
  { id: 31, refId: 'TC-31', title: 'Resize desktop', folderId: 5, tags: [] },
  {
    id: 41,
    refId: 'POC-16',
    title: 'Login by role',
    folderId: 1,
    tags: [],
    content: `Scenario Outline: Login as <role>\n  Given I am <role>\n  Examples:\n    | role |\n    | admin |\n    | viewer |`,
  },
] as any;

function renderSelector(props: any = {}) {
  const onChange = vi.fn();
  render(
    <TestCaseSelector
      folders={folders}
      testCases={testCases}
      selected={[]}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange };
}

describe('TestCaseSelector', () => {
  function OutlineHarness() {
    const [selected, setSelected] = useState<number[]>([]);
    const [outlineSelections, setOutlineSelections] = useState<Record<number, number[]>>({});
    return (
      <TestCaseSelector
        folders={folders}
        testCases={testCases}
        selected={selected}
        onChange={setSelected}
        outlineSelections={outlineSelections}
        onOutlineSelectionsChange={setOutlineSelections}
      />
    );
  }

  it('filters by name query', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-name-filter'), { target: { value: 'Checkout' } });
    expect(screen.getByText('Checkout pay')).toBeTruthy();
    expect(screen.queryByText('Login success')).toBeNull();
  });

  it('filters by folder', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-folder-filter'), { target: { value: '2' } });
    expect(screen.getByText('Checkout pay')).toBeTruthy();
    expect(screen.queryByText('Login success')).toBeNull();
  });

  it('clear filters resets filtered state', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-name-filter'), { target: { value: 'Checkout' } });
    fireEvent.click(screen.getByTestId('testcase-selector-clear-filters'));
    expect(screen.getByText('Login success')).toBeTruthy();
    expect(screen.getByText('Checkout pay')).toBeTruthy();
  });

  it('select visible triggers onChange with visible ids', () => {
    const { onChange } = renderSelector();
    fireEvent.click(screen.getByTestId('testcase-selector-toggle-visible'));
    expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([11, 12, 21]));
  });

  it('folder checkbox toggles all in that folder', () => {
    const { onChange } = renderSelector();
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-checkbox'));
    expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([11, 12]));
  });

  it('does not render excluded ids', () => {
    renderSelector({ excludedIds: [21] });
    expect(screen.queryByText('Checkout pay')).toBeNull();
  });

  it('filters by parent folder including descendant cases', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-folder-filter'), { target: { value: '3' } });
    expect(screen.getByText('Resize desktop')).toBeTruthy();
    expect(screen.queryByText('Login success')).toBeNull();
  });

  it('shows folder paths in the folder dropdown', () => {
    renderSelector();
    const option = screen.getByRole('option', { name: 'Api / Auto Resize / Auto Resize VN' });
    expect(option).toBeTruthy();
  });

  it('parent folder checkbox selects descendant cases', () => {
    const { onChange } = renderSelector();
    fireEvent.click(screen.getByTestId('testcase-selector-folder-3-checkbox'));
    expect(onChange).toHaveBeenCalledWith([31]);
  });

  it('select visible includes descendant cases when parent folder is filtered', () => {
    const { onChange } = renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-folder-filter'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('testcase-selector-toggle-visible'));
    expect(onChange).toHaveBeenCalledWith([31]);
  });

  it('surfaces incomplete project loading in the footer', () => {
    renderSelector({
      loadStatus: { loaded: 1000, total: 1500, complete: false },
    });
    expect(screen.getByText(/Loaded 1000 of 1500 project test cases/i)).toBeTruthy();
    expect(screen.getByText(/1000 of 1500 loaded/i)).toBeTruthy();
  });

  it('surfaces failed project loading in the warning banner', () => {
    renderSelector({
      loadStatus: { loaded: 0, total: 0, complete: false },
    });
    expect(screen.getByText(/Failed to load test cases/i)).toBeTruthy();
    expect(screen.getByText(/0 of 0 loaded/i)).toBeTruthy();
  });

  it('hides folder branches with no matching cases when name filter is active', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-name-filter'), { target: { value: 'Resize desktop' } });
    expect(screen.getByText('Resize desktop')).toBeTruthy();
    expect(screen.queryByTestId('testcase-selector-folder-1-toggle')).toBeNull();
    expect(screen.queryByTestId('testcase-selector-folder-2-toggle')).toBeNull();
    expect(screen.getByTestId('testcase-selector-folder-3-toggle')).toBeTruthy();
  });

  it('hides unrelated folder branches when folder filter is active', () => {
    renderSelector();
    fireEvent.change(screen.getByTestId('testcase-selector-folder-filter'), { target: { value: '2' } });
    expect(screen.getByText('Checkout pay')).toBeTruthy();
    expect(screen.queryByTestId('testcase-selector-folder-1-toggle')).toBeNull();
    expect(screen.queryByTestId('testcase-selector-folder-3-toggle')).toBeNull();
    expect(screen.getByTestId('testcase-selector-folder-2-toggle')).toBeTruthy();
  });

  it('selects all rows by default and supports a partial outline selection', () => {
    render(<OutlineHarness />);

    fireEvent.click(screen.getByTestId('testcase-selector-tc-41'));
    expect(screen.getByText('2/2 rows')).toBeTruthy();

    fireEvent.click(screen.getByTestId('testcase-selector-outline-41-toggle'));
    expect(screen.getByText('POC-16#0')).toBeTruthy();
    expect(screen.getByText('POC-16#1')).toBeTruthy();

    fireEvent.click(screen.getByTestId('testcase-selector-row-41-1'));
    expect(screen.getByText('1/2 rows')).toBeTruthy();
    expect((screen.getByTestId('testcase-selector-tc-41') as HTMLInputElement).indeterminate).toBe(true);
  });

  it('deselects the outline parent when its final row is removed', () => {
    render(<OutlineHarness />);
    fireEvent.click(screen.getByTestId('testcase-selector-tc-41'));
    fireEvent.click(screen.getByTestId('testcase-selector-outline-41-toggle'));
    fireEvent.click(screen.getByTestId('testcase-selector-row-41-0'));
    fireEvent.click(screen.getByTestId('testcase-selector-row-41-1'));

    expect((screen.getByTestId('testcase-selector-tc-41') as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText('0/2 rows')).toBeTruthy();
  });

  it('finds an outline by its complete row reference', () => {
    render(<OutlineHarness />);
    fireEvent.change(screen.getByTestId('testcase-selector-name-filter'), { target: { value: 'POC-16#1' } });
    expect(screen.getByText('Login by role')).toBeTruthy();
    expect(screen.queryByText('Checkout pay')).toBeNull();
  });

  it('keeps the outline tree expandable when row membership is read-only', () => {
    renderSelector({
      selected: [41],
      outlineSelections: { 41: [0] },
      showOutlineRows: true,
    });

    fireEvent.click(screen.getByTestId('testcase-selector-outline-41-toggle'));

    expect(screen.getByText('POC-16#0')).toBeTruthy();
    expect(screen.getByText('POC-16#1')).toBeTruthy();
    expect((screen.getByTestId('testcase-selector-row-41-0') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('testcase-selector-row-41-1') as HTMLInputElement).disabled).toBe(true);
  });

  it('shows route badges for previewable job plans', () => {
    renderSelector({
      embedded: true,
      hideFilters: true,
      folders: [{ id: 1, name: 'Auth', parentId: null }],
      testCases: [{ id: 51, refId: 'POC-1', title: 'Order create', folderId: 1, tags: [{ id: 10, name: 'smoke', color: 'red' }] }],
      planRoutingIndex: {
        previewable: true,
        branchName: 'master',
        requestedBranch: 'master',
        routesByTagId: {
          10: [{ phase: 'P0', name: 'Smoke' }],
        },
      },
    });

    expect(screen.getByTestId('plan-route-badge-51-P0')).toBeTruthy();
    expect(screen.getByText('P0 · Smoke')).toBeTruthy();
  });

  it('shows unmatched label when a case shares no job tags', () => {
    renderSelector({
      embedded: true,
      hideFilters: true,
      planRoutingIndex: {
        previewable: true,
        branchName: 'master',
        requestedBranch: 'master',
        routesByTagId: {
          10: [{ phase: 'P0', name: 'Smoke' }],
        },
      },
    });

    expect(screen.getByTestId('plan-route-unmatched-11')).toBeTruthy();
    expect(screen.getByTestId('plan-route-unmatched-12')).toBeTruthy();
  });
});
