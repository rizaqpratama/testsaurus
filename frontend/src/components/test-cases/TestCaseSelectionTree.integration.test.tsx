import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import type { Folder, TestCase } from '@/types';
import TestCaseSelectionTree from './TestCaseSelectionTree';

const { listByFolder } = vi.hoisted(() => ({ listByFolder: vi.fn() }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { listByFolder } }));
vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 40,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: index * 40, size: 40, key: index })),
  }),
}));

const folders = [
  { id: 1, name: 'Root', parentId: null },
  { id: 2, name: 'Middle', parentId: 1 },
  { id: 3, name: 'Leaf', parentId: 2 },
] as Folder[];
const cases: TestCase[] = [11, 12].map((id, index) => ({
  id,
  refId: `TC-${id}`,
  title: index === 0 ? 'Selected case' : 'Other case',
  content: 'Scenario: demo',
  folderId: 3,
  projectId: 1,
  status: 'draft',
  priority: 'medium',
  automationTestCoverage: 'manual',
  isEmbedded: false,
  sequence: index + 1,
  tags: [],
  metadata: [],
  createdAt: '2026-10-15T00:00:00Z',
  updatedAt: '2026-10-15T00:00:00Z',
}));

beforeEach(() => {
  listByFolder.mockImplementation(async (folderId: number) => ({
    data: folderId === 3 ? cases : [], meta: { pages: 1 },
  }));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function renderTree(overrides: Partial<ComponentProps<typeof TestCaseSelectionTree>> = {}) {
  const props: ComponentProps<typeof TestCaseSelectionTree> = {
    projectId: 1,
    folders,
    counts: { 3: 2 },
    sort: { sortBy: 'sequence', sortDir: 'asc' },
    filteredTestCases: null,
    selected: [11],
    knownTestCases: [cases[0]],
    onChange: vi.fn(),
    ...overrides,
  };
  return { ...render(<TestCaseSelectionTree {...props} />), props };
}

function expectFolder(id: number, selected: number, total: number) {
  const checkbox = screen.getByTestId(`testcase-selector-folder-${id}-checkbox`) as HTMLInputElement;
  expect(checkbox.checked).toBe(total > 0 && selected === total);
  expect(checkbox.indeterminate).toBe(selected > 0 && selected < total);
  expect(checkbox.parentElement?.textContent).toContain(`${selected}/${total}`);
}

async function expandFolder(id: number) {
  fireEvent.click(screen.getByTestId(`testcase-selector-folder-${id}-toggle`));
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
}

describe('TestCaseSelectionTree with lazy folder loading', () => {
  it.each([1, 2])('shows existing selection before any folder loads (%i total cases)', async (total) => {
    listByFolder.mockImplementation(async (folderId: number) => ({
      data: folderId === 3 ? cases.slice(0, total) : [], meta: { pages: 1 },
    }));
    const { props } = renderTree({ counts: { 3: total } });
    expectFolder(1, 1, total);
    expect(listByFolder).not.toHaveBeenCalled();

    for (const id of [1, 2]) {
      await expandFolder(id);
      expectFolder(1, 1, total);
      expectFolder(id + 1, 1, total);
    }
    for (const id of [1, 2, 3]) expectFolder(id, 1, total);
    await expandFolder(3);
    for (const id of [1, 2, 3]) expectFolder(id, 1, total);
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-toggle'));
    expectFolder(1, 1, total);
    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.selected).toEqual([11]);
  });

  it('updates indicators when metadata and selected IDs change without expansion', () => {
    const { props, rerender } = renderTree({ knownTestCases: undefined });
    expectFolder(1, 0, 2);
    rerender(<TestCaseSelectionTree {...props} knownTestCases={[cases[0]]} />);
    expectFolder(1, 1, 2);
    rerender(<TestCaseSelectionTree {...props} knownTestCases={cases} selected={[11, 12]} />);
    expectFolder(1, 2, 2);
    rerender(<TestCaseSelectionTree {...props} knownTestCases={cases} selected={[]} />);
    expectFolder(1, 0, 2);
    expect(listByFolder).not.toHaveBeenCalled();
  });

  it('keeps full selection indicators while leaf contents are still loading', async () => {
    let resolveLeaf!: (response: { data: TestCase[] }) => void;
    const pending = new Promise<{ data: TestCase[] }>((resolve) => { resolveLeaf = resolve; });
    listByFolder.mockImplementation(async (folderId: number) => folderId === 3 ? pending : { data: [] });
    const { props } = renderTree({ knownTestCases: cases, selected: [11, 12] });
    for (const id of [1, 2]) await expandFolder(id);
    fireEvent.click(screen.getByTestId('testcase-selector-folder-3-toggle'));
    expect(screen.getByText('Loading…')).toBeTruthy();
    for (const id of [1, 2, 3]) expectFolder(id, 2, 2);
    await act(async () => { resolveLeaf({ data: cases }); });
    expect(screen.queryByText('Loading…')).toBeNull();
    for (const id of [1, 2, 3]) expectFolder(id, 2, 2);
    expect(props.onChange).not.toHaveBeenCalled();
  });

  it('deduplicates metadata and ignores unselected, excluded and out-of-scope cases', async () => {
    renderTree({
      selected: [11, 11, 12, 99, 100],
      knownTestCases: [...cases, cases[0], { id: 13, folderId: 3 }, { id: 99, folderId: 9 }, { id: 100, folderId: null }],
      excludedIds: [12],
    });
    expectFolder(1, 1, 2);
    for (const id of [1, 2, 3]) await expandFolder(id);
    for (const id of [1, 2, 3]) expectFolder(id, 1, 2);
  });

  it('prefers loaded folder membership over older known metadata', async () => {
    renderTree({
      folders: [...folders, { id: 4, name: 'Other root', parentId: null } as Folder],
      counts: { 3: 2, 4: 1 },
      knownTestCases: [{ id: 11, folderId: 4 }],
    });
    expectFolder(1, 0, 2);
    expectFolder(4, 1, 1);
    for (const id of [1, 2, 3]) await expandFolder(id);
    expectFolder(1, 1, 2);
    expectFolder(4, 0, 1);
  });

  it('uses only filtered matches and restores existing selection when the filter clears', async () => {
    const { props, rerender } = renderTree({ knownTestCases: cases });
    expectFolder(1, 1, 2);
    rerender(<TestCaseSelectionTree {...props} filteredTestCases={[cases[1]]} />);
    for (const id of [1, 2, 3]) expectFolder(id, 0, 1);
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-checkbox'));
    await waitFor(() => expect(props.onChange).toHaveBeenCalledWith([11, 12]));
    expect(listByFolder).not.toHaveBeenCalled();
    rerender(<TestCaseSelectionTree {...props} filteredTestCases={[cases[0]]} />);
    expectFolder(1, 1, 1);
    rerender(<TestCaseSelectionTree {...props} />);
    expectFolder(1, 1, 2);
  });

  it('keeps metadata out of browsing results and still fetches complete folders before selection', async () => {
    const onLoadedCasesChange = vi.fn();
    const { props, rerender } = renderTree({ onLoadedCasesChange });
    expect(onLoadedCasesChange).toHaveBeenLastCalledWith([]);
    const callbackCount = onLoadedCasesChange.mock.calls.length;
    rerender(<TestCaseSelectionTree {...props} knownTestCases={[...cases]} />);
    expect(onLoadedCasesChange).toHaveBeenCalledTimes(callbackCount);
    expect(screen.queryByText('Selected case')).toBeNull();
    expect(listByFolder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('testcase-selector-toggle-visible'));
    expect(props.onChange).toHaveBeenLastCalledWith([11]);
    vi.mocked(props.onChange).mockClear();

    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-checkbox'));
    await waitFor(() => expect(props.onChange).toHaveBeenCalledWith([11, 12]));
    expect(listByFolder.mock.calls.map(([id]) => id)).toEqual([1, 2, 3]);
    expect(onLoadedCasesChange).toHaveBeenLastCalledWith(cases);
  });

  it.each(['failed', 'incomplete'])('preserves selection safeguards for %s descendant loads', async (failure) => {
    listByFolder.mockImplementation(async (folderId: number) => {
      if (folderId === 3 && failure === 'failed') throw new Error('Network unavailable');
      return { data: folderId === 3 ? [cases[0]] : [], meta: { pages: 1 } };
    });
    const { props } = renderTree({ knownTestCases: cases, selected: [11, 12] });
    expectFolder(1, 2, 2);
    fireEvent.click(screen.getByTestId('testcase-selector-folder-1-checkbox'));
    await screen.findByText(failure === 'failed' ? /Could not load every case/ : /did not return all of its cases/);
    expect(props.onChange).not.toHaveBeenCalled();
    expectFolder(1, 2, 2);
  });
});
