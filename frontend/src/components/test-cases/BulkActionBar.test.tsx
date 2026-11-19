import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import BulkActionBar, { clearBulkUpdatedNotice } from './BulkActionBar';

const { mockHasScope, mockGet, mockDuplicate, mockListByFolder, mockGetTree, mockCreateFolder, mockApplyBulkTags, mockListTags, mockUpdate } = vi.hoisted(() => ({
  mockHasScope: vi.fn(() => true),
  mockGet: vi.fn(),
  mockDuplicate: vi.fn(),
  mockListByFolder: vi.fn(),
  mockGetTree: vi.fn(),
  mockCreateFolder: vi.fn(),
  mockApplyBulkTags: vi.fn(),
  mockListTags: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('@/lib/useProjectScope', () => ({ useHasScope: mockHasScope }));

vi.mock('./AddToTestRunDialog', () => ({
  ADD_TO_RUN_MAX_CASES: 500,
  default: ({ testCases, note }: any) => (
    <div data-testid="add-to-run-dialog-stub">{testCases.length} cases{note ? ` · ${note}` : ''}</div>
  ),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: mockGet,
    duplicate: mockDuplicate,
    listByFolder: mockListByFolder,
    update: mockUpdate,
    delete: vi.fn(),
    applyBulkTags: mockApplyBulkTags,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: {
    listByProject: mockListTags,
    create: vi.fn(),
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree, create: mockCreateFolder },
}));

vi.mock('@/store', () => {
  const state = {
    refreshFolders: vi.fn(),
    selectedTestSuiteIds: { 1: 5 } as Record<number, number>,
  };
  return {
    useAppStore: vi.fn((selector?: (s: typeof state) => unknown) =>
      selector ? selector(state) : state,
    ),
  };
});

const folderTree = [
  { id: 3, name: 'Auth', projectId: 1, children: [] },
];

function renderBar(overrides: Partial<React.ComponentProps<typeof BulkActionBar>> = {}) {
  const props = {
    selectedIds: new Set([11, 12]),
    onClear: vi.fn(),
    onRefresh: vi.fn(),
    projectId: 1,
    ...overrides,
  };
  return { ...render(<BulkActionBar {...props} />), props };
}

describe('BulkActionBar duplicate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearBulkUpdatedNotice();
    mockGetTree.mockResolvedValue({ data: folderTree });
    mockListByFolder.mockResolvedValue({ data: [] });
    mockDuplicate.mockResolvedValue({ data: { id: 100 } });
    mockGet.mockImplementation((id: number) =>
      Promise.resolve({ data: { id, title: id === 11 ? 'Login flow' : 'Logout flow' } }),
    );
    mockApplyBulkTags.mockResolvedValue({ data: { updated: 2 } });
    mockListTags.mockResolvedValue({
      data: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
    });
  });

  afterEach(cleanup);

  it('offers a duplicate action for a test-case selection', () => {
    renderBar();
    expect(screen.getByRole('button', { name: /Duplicate…/ })).toBeTruthy();
  });

  it('disables duplicate when only folders are selected', () => {
    renderBar({ selectedIds: new Set<number>(), folderCount: 2 });
    const button = screen.getByRole('button', { name: /Duplicate…/ }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });

  it('copies each selected case into the chosen folder with a numbered title', async () => {
    const { props } = renderBar();

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());

    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 2' }));

    await waitFor(() => expect(mockDuplicate).toHaveBeenCalledTimes(2));
    expect(mockDuplicate).toHaveBeenCalledWith(11, { title: 'Login flow (1)', folderId: 3 });
    expect(mockDuplicate).toHaveBeenCalledWith(12, { title: 'Logout flow (1)', folderId: 3 });
    await waitFor(() => expect(props.onRefresh).toHaveBeenCalled());
    expect(props.onClear).toHaveBeenCalled();
  });

  it('skips titles already used in the destination', async () => {
    mockListByFolder.mockResolvedValue({ data: [{ id: 1, title: 'Login flow (1)' }] });
    renderBar({ selectedIds: new Set([11]) });

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 1' }));

    await waitFor(() => expect(mockDuplicate).toHaveBeenCalledTimes(1));
    expect(mockDuplicate).toHaveBeenCalledWith(11, { title: 'Login flow (2)', folderId: 3 });
  });

  it('can create the destination folder from the picker', async () => {
    mockCreateFolder.mockResolvedValue({ data: { id: 42, name: 'Copies' } });
    mockGetTree
      .mockResolvedValueOnce({ data: folderTree })
      .mockResolvedValue({ data: [...folderTree, { id: 42, name: 'Copies', projectId: 1, children: [] }] });

    renderBar({ selectedIds: new Set([11]) });

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: /New folder at the root/ }));
    fireEvent.change(screen.getByLabelText('New folder name'), { target: { value: 'Copies' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    // Root-level folders need the browsed suite; subfolders inherit it.
    await waitFor(() =>
      expect(mockCreateFolder).toHaveBeenCalledWith(1, {
        name: 'Copies',
        parentId: undefined,
        testSuiteId: 5,
      }),
    );

    await waitFor(() => expect(screen.getByText('Copies')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 1' }));

    await waitFor(() =>
      expect(mockDuplicate).toHaveBeenCalledWith(11, { title: 'Login flow (1)', folderId: 42 }),
    );
  });

  it('keeps a partial batch on screen and skips the copies that landed', async () => {
    mockDuplicate
      .mockResolvedValueOnce({ data: { id: 100 } })
      .mockRejectedValueOnce(new Error('Server exploded'));

    const { props } = renderBar();

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 2' }));

    await waitFor(() => expect(screen.getByText(/1 of 2 copied so far/)).toBeTruthy());
    // Refreshed so the one that landed shows up, but not cleared — the dialog
    // is still open on an unfinished batch.
    expect(props.onRefresh).toHaveBeenCalled();
    expect(props.onClear).not.toHaveBeenCalled();

    mockDuplicate.mockResolvedValue({ data: { id: 101 } });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 2' }));

    await waitFor(() => expect(mockDuplicate).toHaveBeenCalledTimes(3));
    // The retry only re-sends the failed one.
    expect(mockDuplicate.mock.calls.filter(([id]) => id === 11)).toHaveLength(1);
    await waitFor(() => expect(props.onClear).toHaveBeenCalled());
  });

  it('reports the destination folder once the batch completes', async () => {
    const onDuplicated = vi.fn();
    renderBar({ selectedIds: new Set([11]), onDuplicated });

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 1' }));

    await waitFor(() => expect(onDuplicated).toHaveBeenCalledWith(3));
  });

  it('does not report a destination while the batch is unfinished', async () => {
    mockDuplicate.mockRejectedValue(new Error('Server exploded'));
    const onDuplicated = vi.fn();
    renderBar({ selectedIds: new Set([11]), onDuplicated });

    fireEvent.click(screen.getByRole('button', { name: /Duplicate…/ }));
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate 1' }));

    // Nothing landed, so the server's own message stands alone.
    await waitFor(() => expect(screen.getByText('Server exploded')).toBeTruthy());
    expect(onDuplicated).not.toHaveBeenCalled();
  });
});

function openEditMenu() {
  fireEvent.pointerDown(screen.getByRole('button', { name: /Edit/ }), { button: 0, ctrlKey: false });
}

describe('BulkActionBar field updates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearBulkUpdatedNotice();
    mockUpdate.mockResolvedValue({ data: {} });
  });

  afterEach(cleanup);

  async function applyAndKeepSelection(buttonName: string) {
    const { props } = renderBar();
    openEditMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: buttonName }));
    fireEvent.click(screen.getByRole('button', { name: `Update ${buttonName}` }));

    await waitFor(() => expect(props.onRefresh).toHaveBeenCalled());
    expect(props.onClear).not.toHaveBeenCalled();
    expect(screen.getByText('Updated!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
    return mockUpdate.mock.calls;
  }

  it('keeps the selection after a status update', async () => {
    const calls = await applyAndKeepSelection('Status');
    expect(calls).toEqual([
      [11, { status: 'draft' }],
      [12, { status: 'draft' }],
    ]);
  });

  it('keeps the selection after a coverage update', async () => {
    const calls = await applyAndKeepSelection('Coverage');
    expect(calls).toEqual([
      [11, { automationTestCoverage: 'manual' }],
      [12, { automationTestCoverage: 'manual' }],
    ]);
  });

  it('keeps the selection after a priority update', async () => {
    const calls = await applyAndKeepSelection('Priority');
    expect(calls).toEqual([
      [11, { priority: 'medium' }],
      [12, { priority: 'medium' }],
    ]);
  });
});

describe('BulkActionBar edit menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearBulkUpdatedNotice();
    mockGetTree.mockResolvedValue({ data: folderTree });
    mockListByFolder.mockResolvedValue({ data: [] });
    mockListTags.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('opens the existing status, coverage, and priority modals from Edit', () => {
    renderBar();

    openEditMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Status' }));
    expect(screen.getByRole('heading', { name: 'Set status for 2 test cases' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

    openEditMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coverage' }));
    expect(screen.getByRole('heading', { name: 'Set coverage for 2 test cases' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));

    openEditMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Priority' }));
    expect(screen.getByRole('heading', { name: 'Set priority for 2 test cases' })).toBeTruthy();
  });

  it('disables Edit and Tags when only folders are selected', () => {
    renderBar({ selectedIds: new Set<number>(), folderCount: 2 });
    expect((screen.getByRole('button', { name: /Edit/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: /Tags/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('BulkActionBar tags', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearBulkUpdatedNotice();
    mockGetTree.mockResolvedValue({ data: folderTree });
    mockApplyBulkTags.mockResolvedValue({ data: { updated: 2 } });
    mockListTags.mockResolvedValue({
      data: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
    });
  });

  afterEach(cleanup);

  async function openTags() {
    fireEvent.click(screen.getByRole('button', { name: /Tags/ }));
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Replace' })).toBeTruthy());
  }

  it('allows replace with no tags and disables append and remove until a tag is chosen', async () => {
    renderBar();
    await openTags();

    expect((screen.getByRole('button', { name: 'Replace tags' }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByRole('radio', { name: 'Append' }));
    expect((screen.getByRole('button', { name: 'Add tags' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Remove' }));
    expect((screen.getByRole('button', { name: 'Remove tags' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('sends one bulk request for the chosen mode', async () => {
    const { props } = renderBar();
    await openTags();

    fireEvent.click(screen.getByRole('radio', { name: 'Append' }));
    fireEvent.focus(screen.getByPlaceholderText('Add tags...'));
    fireEvent.click(screen.getByRole('button', { name: 'smoke' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add tags' }));

    await waitFor(() =>
      expect(mockApplyBulkTags).toHaveBeenCalledTimes(1),
    );
    expect(mockApplyBulkTags).toHaveBeenCalledWith(1, {
      testCaseIds: [11, 12],
      mode: 'append',
      tagIds: [1],
    });
    await waitFor(() => expect(props.onRefresh).toHaveBeenCalled());
    expect(props.onClear).not.toHaveBeenCalled();
    expect(screen.getByText('Updated!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear' })).toBeTruthy();
  });

  it('sends an empty tag list when replace clears tags', async () => {
    renderBar();
    await openTags();
    fireEvent.click(screen.getByRole('button', { name: 'Replace tags' }));

    await waitFor(() =>
      expect(mockApplyBulkTags).toHaveBeenCalledWith(1, {
        testCaseIds: [11, 12],
        mode: 'replace',
        tagIds: [],
      }),
    );
  });

  it('keeps the modal open when the request fails', async () => {
    mockApplyBulkTags.mockRejectedValue(new Error('One or more tags are not in this project'));
    const { props } = renderBar();
    await openTags();
    fireEvent.click(screen.getByRole('button', { name: 'Replace tags' }));

    await waitFor(() => expect(screen.getByText('One or more tags are not in this project')).toBeTruthy());
    expect(props.onClear).not.toHaveBeenCalled();
  });
});

describe('BulkActionBar add to run', () => {
  const inSuite = (id: number, testSuiteId: number | null = 5) => ({ id, folderId: 3, refId: `TC-${id}`, title: `Case ${id}`, testSuiteId });
  const oneSuite = [inSuite(11), inSuite(12)];
  const button = () => screen.getByTestId('bulk-add-to-test-run') as HTMLButtonElement;

  beforeEach(() => {
    vi.clearAllMocks();
    clearBulkUpdatedNotice();
    mockHasScope.mockReturnValue(true);
  });
  afterEach(cleanup);

  it('is hidden without addToRunCases or without the run-write scope', () => {
    renderBar();
    expect(screen.queryByTestId('bulk-add-to-test-run')).toBeNull();
    cleanup();

    mockHasScope.mockReturnValue(false);
    renderBar({ addToRunCases: oneSuite });
    expect(screen.queryByTestId('bulk-add-to-test-run')).toBeNull();
  });

  it('opens the dialog with every selected case when they share a suite', () => {
    renderBar({ addToRunCases: oneSuite });

    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    expect(screen.getByTestId('add-to-run-dialog-stub').textContent).toBe('2 cases');
  });

  it('is disabled when the cases span two suites or one has none', () => {
    renderBar({ addToRunCases: [inSuite(11, 5), inSuite(12, 6)] });
    expect(button().disabled).toBe(true);
    expect(button().title).toBe('Selected test cases must all be in one test suite');
    cleanup();

    renderBar({ addToRunCases: [inSuite(11, 5), inSuite(12, null)] });
    expect(button().disabled).toBe(true);
    expect(button().title).toBe('Selected test cases must all be in one test suite');
  });

  it('is disabled above 500 cases', () => {
    renderBar({ selectedIds: new Set(Array.from({ length: 501 }, (_, i) => i + 1)), addToRunCases: oneSuite });

    expect(button().disabled).toBe(true);
    expect(button().title).toBe('Select at most 500 test cases to add them to a run');
  });

  it('is disabled for a folder-only selection', () => {
    renderBar({ selectedIds: new Set(), folderCount: 2, addToRunCases: [] });

    expect(button().disabled).toBe(true);
    expect(button().title).toBe('Select test cases to add them to a run');
  });

  it('passes the folders note to the dialog', () => {
    renderBar({ folderCount: 1, addToRunCases: oneSuite });

    fireEvent.click(button());
    expect(screen.getByTestId('add-to-run-dialog-stub').textContent).toContain('selected folders are not expanded');
  });

  it('keeps the selection while the dialog is open', () => {
    const { props } = renderBar({ addToRunCases: oneSuite });

    fireEvent.click(button());
    expect(props.onClear).not.toHaveBeenCalled();
  });
});
