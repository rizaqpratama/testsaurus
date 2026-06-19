import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import TestCaseSelector from './TestCaseSelector';

afterEach(cleanup);

const folders = [
  { id: 1, name: 'Auth', parentId: null },
  { id: 2, name: 'Checkout', parentId: null },
] as any;

const testCases = [
  { id: 11, refId: 'TC-11', title: 'Login success', folderId: 1, tags: [{ name: 'smoke' }] },
  { id: 12, refId: 'TC-12', title: 'Login failed', folderId: 1, tags: [{ name: 'regression' }] },
  { id: 21, refId: 'TC-21', title: 'Checkout pay', folderId: 2, tags: [{ name: 'smoke' }, { name: 'api' }] },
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
});
