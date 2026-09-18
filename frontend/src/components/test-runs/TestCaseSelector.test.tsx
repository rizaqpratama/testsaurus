import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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
});
