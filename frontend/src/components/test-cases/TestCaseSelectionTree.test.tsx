import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import TestCaseSelectionTree from './TestCaseSelectionTree';

const { hookState } = vi.hoisted(() => ({
  hookState: {
    counts: {} as Record<number, number>,
    loadedTests: new Map<number, any[]>(),
    loadingFolderIds: new Set<number>(),
    failedFolderIds: new Set<number>(),
    loadFolder: vi.fn(async () => undefined),
    loadFolders: vi.fn(async (ids: number[]) => new Map(ids.map((id) => [id, hookState.loadedTests.get(id) ?? []])) as any),
  },
}));

vi.mock('./hooks/useFolderTestCases', () => ({ useFolderTestCases: () => hookState }));
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 40,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 40, size: 40, key: index })),
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  hookState.loadingFolderIds = new Set();
  hookState.failedFolderIds = new Set();
});

const folders = [
  { id: 1, name: 'Auth', parentId: null },
  { id: 2, name: 'Checkout', parentId: null },
  { id: 3, name: 'Api', parentId: null },
  { id: 4, name: 'Auto Resize', parentId: 3 },
  { id: 5, name: 'Auto Resize VN', parentId: 4 },
] as any;

const cases = [
  { id: 11, refId: 'TC-11', title: 'Login success', folderId: 1, tags: [{ name: 'smoke' }] },
  { id: 12, refId: 'TC-12', title: 'Login failed', folderId: 1, tags: [{ name: 'regression' }] },
  { id: 21, refId: 'TC-21', title: 'Checkout pay', folderId: 2, tags: [{ name: 'smoke' }] },
  { id: 31, refId: 'TC-31', title: 'Resize desktop', folderId: 5, tags: [] },
  { id: 41, refId: 'POC-16', title: 'Login by role', folderId: 1, tags: [], content: 'Scenario Outline: Login as <role>\n Given I am <role>\n Examples:\n | role |\n | admin |\n | viewer |' },
] as any;

function setLoaded(values: any[] = cases) {
  hookState.loadedTests = new Map<number, any[]>();
  values.forEach((testCase) => {
    const current = hookState.loadedTests.get(testCase.folderId) ?? [];
    hookState.loadedTests.set(testCase.folderId, [...current, testCase]);
  });
  hookState.counts = { 1: 3, 2: 1, 3: 0, 4: 0, 5: 1 };
  hookState.loadFolders.mockImplementation(async (ids: number[]) =>
    new Map(ids.map((id) => [id, hookState.loadedTests.get(id) ?? []])) as any,
  );
}

function renderTree(props: Record<string, unknown> = {}) {
  setLoaded();
  const onChange = vi.fn();
  render(
    <TestCaseSelectionTree
      projectId={1}
      folders={folders}
      counts={hookState.counts}
      sort={{ sortBy: 'sequence', sortDir: 'asc' }}
      filteredTestCases={null}
      selected={[]}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange };
}

describe('TestCaseSelectionTree', () => {
  it('selects all loaded visible cases', () => {
    const { onChange } = renderTree();
    fireEvent.click(screen.getByTestId('testcase-selector-toggle-visible'));
    expect(onChange).toHaveBeenCalledWith(expect.arrayContaining([11, 12, 21, 31, 41]));
  });

  it('loads every descendant folder before selecting a folder', async () => {
    const { onChange } = renderTree();
    fireEvent.click(screen.getByTestId('testcase-selector-folder-3-checkbox'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([31]));
    expect(hookState.loadFolders).toHaveBeenCalledWith([3, 4, 5]);
  });

  it('does not commit a partial selection when a descendant folder fails to load', async () => {
    hookState.loadFolders.mockResolvedValueOnce(new Map([[3, []], [4, []]]) as any);
    const { onChange } = renderTree();
    fireEvent.click(screen.getByTestId('testcase-selector-folder-3-checkbox'));
    await waitFor(() => expect(screen.getByText(/Could not load every case/i)).toBeTruthy());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not render excluded cases or include them in select-all', () => {
    const { onChange } = renderTree({ excludedIds: [21] });
    fireEvent.click(screen.getByTestId('testcase-selector-toggle-visible'));
    expect(onChange).toHaveBeenCalledWith(expect.not.arrayContaining([21]));
    expect(screen.queryByText('Checkout pay')).toBeNull();
  });

  it('limits folder selection to filtered matches', async () => {
    const { onChange } = renderTree({ filteredTestCases: [cases[0], cases[2]] });
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-checkbox'));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([11]));
    expect(hookState.loadFolders).not.toHaveBeenCalled();
  });

  it('expands a folder lazily and fetches its direct cases', () => {
    renderTree();
    fireEvent.click(screen.getByTestId('testcase-selector-folder-3-toggle'));
    expect(hookState.loadFolder).toHaveBeenCalledWith(3);
  });

  it('preserves outline row selection semantics', () => {
    function Harness() {
      const [selected, setSelected] = useState<number[]>([]);
      const [outlineSelections, setOutlineSelections] = useState<Record<number, number[]>>({});
      return (
        <TestCaseSelectionTree
          projectId={1}
          folders={folders}
          counts={hookState.counts}
          sort={{ sortBy: 'sequence', sortDir: 'asc' }}
          filteredTestCases={null}
          selected={selected}
          onChange={setSelected}
          outlineSelections={outlineSelections}
          onOutlineSelectionsChange={setOutlineSelections}
          showOutlineRows
        />
      );
    }
    setLoaded();
    render(<Harness />);
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-toggle'));
    fireEvent.click(screen.getByTestId('testcase-selector-outline-41-toggle'));
    fireEvent.click(screen.getByTestId('testcase-selector-row-41-0'));
    expect(screen.getByTestId('testcase-selector-tc-41')).toBeTruthy();
  });
});
