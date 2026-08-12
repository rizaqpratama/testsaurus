import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import BulkActionBar from './BulkActionBar';

const { mockGet, mockDuplicate, mockListByFolder, mockGetTree, mockCreateFolder } = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockDuplicate: vi.fn(),
  mockListByFolder: vi.fn(),
  mockGetTree: vi.fn(),
  mockCreateFolder: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    get: mockGet,
    duplicate: mockDuplicate,
    listByFolder: mockListByFolder,
    update: vi.fn(),
    delete: vi.fn(),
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
    mockGetTree.mockResolvedValue({ data: folderTree });
    mockListByFolder.mockResolvedValue({ data: [] });
    mockDuplicate.mockResolvedValue({ data: { id: 100 } });
    mockGet.mockImplementation((id: number) =>
      Promise.resolve({ data: { id, title: id === 11 ? 'Login flow' : 'Logout flow' } }),
    );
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
