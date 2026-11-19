import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ProjectTree from './ProjectTree';
import type { Folder, TestCase } from '@/types';

vi.mock('@/lib/useProjectScope', () => ({ useHasScope: () => true }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const { mockDelete, mockListByFolder, mockCreate, mockUpdate, mockSearch, mockReorderFolder } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockListByFolder: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockSearch: vi.fn(),
  mockReorderFolder: vi.fn(),
}));

const { mockGetDeleteImpact, mockTrash } = vi.hoisted(() => ({
  mockGetDeleteImpact: vi.fn(),
  mockTrash: vi.fn(),
}));

const noImpact = { data: { selectedCount: 0, referenced: [], confirmationRequired: null, confirmationKind: null } };

const { mockFolderCreate, mockFolderDelete, mockFolderUpdate, mockGetTestCaseCounts } = vi.hoisted(() => ({
  mockFolderCreate: vi.fn(),
  mockFolderDelete: vi.fn(),
  mockFolderUpdate: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
}));

const { mockListByProject, mockTagCreate } = vi.hoisted(() => ({
  mockListByProject: vi.fn(),
  mockTagCreate: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    delete: mockDelete,
    getDeleteImpact: mockGetDeleteImpact,
    trash: mockTrash,
    listByFolder: mockListByFolder,
    create: mockCreate,
    update: mockUpdate,
    search: mockSearch,
    reorderFolder: mockReorderFolder,
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    create: mockFolderCreate,
    delete: mockFolderDelete,
    update: mockFolderUpdate,
    getTestCaseCounts: mockGetTestCaseCounts,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: { listByProject: mockListByProject, create: mockTagCreate },
}));

vi.mock('@/store', () => {
  // Selector-aware: the tree and the bulk bar beneath it both read single fields.
  const state = {
    openSplitView: vi.fn(),
    refreshFolders: vi.fn(),
    selectedTestSuiteIds: {} as Record<number, number>,
  };
  return {
    useAppStore: vi.fn((selector?: (s: typeof state) => unknown) =>
      selector ? selector(state) : state,
    ),
  };
});

const mockFolders: Folder[] = [
  {
    id: 1,
    name: 'Auth',
    projectId: 1,
    testSuiteId: 1,
    parentId: null,
    position: 0,
    children: [],
    createdAt: '2024-01-15T10:00:00Z',
    updatedAt: '2024-01-15T10:00:00Z',
  },
];

const mockTestCase: TestCase = {
  id: 1,
  title: 'Login Test',
  status: 'active',
  priority: 'high',
  automationTestCoverage: 'auto',
  folderId: 1,
  tags: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
  updatedAt: '2024-01-15T10:00:00Z',
  content: '',
  metadata: [],
  isEmbedded: false,
  sequence: 1,
  createdAt: '2024-01-15T10:00:00Z',
  projectId: 1,
  refId: 'TC-001',
};

describe('ProjectTree', () => {
  const mockOnRefresh = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: [] });
    mockListByFolder.mockResolvedValue({ data: [] });
    mockGetTestCaseCounts.mockResolvedValue({ data: {} });
    mockSearch.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('renders the filter and test case cards, each titled', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('Search & Filter')).toBeTruthy();
    expect(screen.getByText('Test Cases')).toBeTruthy();
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' }));
  });

  it('renders folders', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('Auth')).toBeTruthy();
  });

  it('lazily loads and renders test cases when a depth-0 folder auto-expands', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' });
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
  });

  it('does not re-fetch a folder that is already loaded when it is re-expanded', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('Auth'));
    fireEvent.click(screen.getByText('Auth'));

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);
  });

  it('shows a retry option when a folder fails to load, and reloads on retry', async () => {
    mockListByFolder
      .mockRejectedValueOnce(new Error('network error'))
      .mockResolvedValueOnce({ data: [mockTestCase] });

    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    await waitFor(() => expect(screen.getByText('Retry')).toBeTruthy());
    fireEvent.click(screen.getByText('Retry'));

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(2);
  });

  it('shows empty state when no folders', () => {
    render(<ProjectTree folders={[]} counts={{}} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('No folders yet')).toBeTruthy();
    expect(screen.getByText(/Add Root Directory/)).toBeTruthy();
  });

  it('has no folder-creation action of its own', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.queryByText('New Folder')).toBeNull();
    expect(screen.queryByTitle('New subfolder')).toBeNull();
    expect(screen.queryByTitle('New test case in this folder')).toBeNull();
  });

  it('leaves Generate to the page header', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.queryByText('Generate')).toBeNull();
  });

  it('shows test case refId', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('TC-001')).toBeTruthy());
  });

  it('shows and clears selection bar when selecting a folder with no test cases', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalled());

    const selectButtons = screen.getAllByRole('checkbox', { name: 'Select' });
    fireEvent.click(selectButtons[0]);
    // Folder-only selection reports folders alone, never "· 0 test cases".
    await waitFor(() => expect(screen.getByText('1 folder selected')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('1 folder selected')).toBeNull();
  });

  it('selecting a folder selects its branch and enables coverage action', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select' })[0]);
    expect(screen.getByRole('button', { name: 'Edit' }).hasAttribute('disabled')).toBe(false);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Edit' }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coverage' }));
    expect(screen.getByRole('heading', { name: 'Set coverage for 1 test case' })).toBeTruthy();
  });

  it('bulk delete only deletes the top-level selected folder when the branch is selected', async () => {
    const nestedFolders: Folder[] = [
      {
        id: 1,
        name: 'Auth',
        projectId: 1,
        testSuiteId: 1,
        parentId: null,
        position: 0,
        children: [
          {
            id: 2,
            name: 'Login',
            projectId: 1,
            testSuiteId: 1,
            parentId: 1,
            position: 0,
            children: [],
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
          },
        ],
        createdAt: '2024-01-15T10:00:00Z',
        updatedAt: '2024-01-15T10:00:00Z',
      },
    ];

    mockGetDeleteImpact.mockResolvedValue(noImpact);
    mockTrash.mockResolvedValue({ data: { trashBatchId: 'batch-1', count: 0 } });

    render(<ProjectTree folders={nestedFolders} counts={{}} projectId={1} onRefresh={mockOnRefresh} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select' })[0]);
    // Selecting a folder now fetches its unloaded test cases before the
    // selection lands, so the bar appears a tick later.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect((screen.getByTestId('confirm-dialog-confirm') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      // One request covers the branch root only; the nested folder rides along server-side.
      expect(mockTrash).toHaveBeenCalledTimes(1);
      expect(mockTrash).toHaveBeenCalledWith(1, [], undefined, [1]);
      expect(mockOnRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('confirm-dialog-confirm')).toBeNull();
    });
  });

  it('enables coverage action when test case is selected', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    const selectButtons = screen.getAllByRole('checkbox', { name: 'Select' });
    fireEvent.click(selectButtons[1]);
    expect(screen.getByRole('button', { name: 'Edit' }).hasAttribute('disabled')).toBe(false);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Edit' }), { button: 0, ctrlKey: false });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Coverage' }));
    expect(screen.getByRole('heading', { name: 'Set coverage for 1 test case' })).toBeTruthy();
  });

  it('select-all only selects test cases from folders that are already loaded', async () => {
    const nestedFolders: Folder[] = [
      {
        id: 1,
        name: 'Auth',
        projectId: 1,
        testSuiteId: 1,
        parentId: null,
        position: 0,
        children: [
          {
            id: 2,
            name: 'Login',
            projectId: 1,
            testSuiteId: 1,
            parentId: 1,
            position: 0,
            children: [],
            createdAt: '2024-01-15T10:00:00Z',
            updatedAt: '2024-01-15T10:00:00Z',
          },
        ],
        createdAt: '2024-01-15T10:00:00Z',
        updatedAt: '2024-01-15T10:00:00Z',
      },
    ];
    const rootTestCase: TestCase = { ...mockTestCase, id: 1, folderId: 1 };
    const nestedTestCase: TestCase = { ...mockTestCase, id: 2, title: 'Nested test', folderId: 2 };
    mockListByFolder.mockImplementation((folderId: number) =>
      Promise.resolve({ data: folderId === 1 ? [rootTestCase] : [nestedTestCase] }),
    );

    render(<ProjectTree folders={nestedFolders} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    // Only the depth-0 "Auth" folder auto-expands and loads; "Login" (depth 1) stays collapsed.
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    expect(mockListByFolder).toHaveBeenCalledTimes(1);
    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' });

    // Buttons in DOM order: [0] Auth folder checkbox, [1] Login folder checkbox, [2] Login Test tc checkbox.
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select' })[2]);
    fireEvent.click(screen.getByText('Select all shown'));

    expect(screen.getByText(/1 test case selected/i)).toBeTruthy();
  });

  describe('filtering', () => {
    const collapsedChildFolder: Folder = {
      id: 2,
      name: 'Login',
      projectId: 1,
      testSuiteId: 1,
      parentId: 1,
      position: 0,
      children: [],
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z',
    };
    const nestedFolders: Folder[] = [{ ...mockFolders[0], children: [collapsedChildFolder] }];
    const matchInCollapsedFolder: TestCase = { ...mockTestCase, id: 99, title: 'Reset password', folderId: 2 };

    const onePage = (data: TestCase[]) => ({ data, meta: { page: 1, limit: 200, total: data.length, pages: 1 } });

    const typeQuery = (value: string) =>
      fireEvent.change(screen.getByPlaceholderText('Search test cases…'), { target: { value } });

    it('shows Basic and Advanced as peer sections, not one nested in the other', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      // Both toggles are reachable without opening anything first.
      const basic = screen.getByRole('button', { name: /Basic Filter/ });
      const advanced = screen.getByRole('button', { name: /Advanced Filter/ });

      // Neither contains the other.
      expect(basic.contains(advanced)).toBe(false);
      expect(advanced.contains(basic)).toBe(false);

      // Opening Basic alone reveals the status/priority/coverage pills.
      fireEvent.click(basic);
      expect(screen.getByRole('button', { name: 'critical' })).toBeTruthy();
    });

    it('does not query until Search is pressed', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue(onePage([matchInCollapsedFolder]));
      render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      typeQuery('reset');
      // The old behaviour fired a debounced request here; nothing should now.
      await waitFor(() => expect(mockListByFolder).toHaveBeenCalled());
      expect(mockSearch).not.toHaveBeenCalled();
      expect(screen.queryByText('Reset password')).toBeNull();
    });

    it('surfaces a match in a folder that was never expanded once Search is pressed', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue(onePage([matchInCollapsedFolder]));
      render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      typeQuery('reset');
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      await waitFor(() =>
        expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, page: 1, limit: 200, sortBy: 'sequence', sortDir: 'asc', q: 'reset' }),
      );
      // Rendered nested under its folder, not as a flat list.
      await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());
      expect(screen.getByText('Login')).toBeTruthy();
    });

    it('hides folders with no matches while filtered', async () => {
      const withEmptySibling: Folder[] = [
        ...nestedFolders,
        { ...mockFolders[0], id: 3, name: 'Checkout', children: [] },
      ];
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue(onePage([matchInCollapsedFolder]));
      render(<ProjectTree folders={withEmptySibling} counts={{ 1: 0, 2: 1, 3: 5 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Checkout')).toBeTruthy());

      typeQuery('reset');
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());
      expect(screen.queryByText('Checkout')).toBeNull();
    });

    it('Clear restores the unfiltered lazy tree', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue(onePage([matchInCollapsedFolder]));
      render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      typeQuery('reset');
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());

      fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

      await waitFor(() => expect(screen.queryByText('Reset password')).toBeNull());
      expect(screen.getByText('Auth')).toBeTruthy();
    });

    it('reports results that live outside the current suite', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      // Two matches project-wide, but only one sits in a folder this tree knows about.
      mockSearch.mockResolvedValue({
        data: [matchInCollapsedFolder, { ...mockTestCase, id: 100, title: 'Other suite', folderId: 999 }],
        meta: { page: 1, limit: 200, total: 2, pages: 1 },
      });
      render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      typeQuery('reset');
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      await waitFor(() => expect(screen.getByText(/1 in other suites/)).toBeTruthy());
    });
  });

  it('clicking a test case row selects it instead of navigating', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    const title = screen.getByText('Login Test');
    expect(title.closest('a')).toBeNull();

    fireEvent.click(title);
    expect(screen.getByText(/1 test case selected/i)).toBeTruthy();
  });

  it('exposes the split-view button without hovering', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    const openButton = screen.getByTitle('Open in split view');
    expect(openButton.className).not.toContain('hidden');
  });

  it('clicking a folder row selects it without expanding or navigating', async () => {
    const nestedFolders: Folder[] = [
      { ...mockFolders[0], children: [{ ...mockFolders[0], id: 2, name: 'Login', parentId: 1 }] },
    ];
    render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());

    const login = screen.getByText('Login');
    expect(login.closest('a')).toBeNull();

    // "Login" is depth 1, so it starts collapsed and has never loaded its test cases.
    expect(mockListByFolder).not.toHaveBeenCalledWith(2, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' });

    fireEvent.click(login);
    await waitFor(() => expect(screen.getByText(/selected/i)).toBeTruthy());
    // Still collapsed — a row click selects but must not expand.
    expect(screen.getByTitle('Expand')).toBeTruthy();
  });

  it('the chevron expands a folder without changing selection', async () => {
    const nestedFolders: Folder[] = [
      { ...mockFolders[0], children: [{ ...mockFolders[0], id: 2, name: 'Login', parentId: 1 }] },
    ];
    mockListByFolder.mockResolvedValue({ data: [] });
    render(<ProjectTree folders={nestedFolders} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());

    // Chevrons in DOM order: [0] Auth (expanded), [1] Login (collapsed).
    fireEvent.click(screen.getAllByRole('button', { name: 'Expand' })[0]);

    await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(2, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' }));
    expect(screen.queryByText(/selected/i)).toBeNull();
  });

  describe('selection', () => {
    // Auth ─┬─ Login (never expanded: depth 1)
    //       └─ "Login Test"
    const nested: Folder[] = [
      {
        ...mockFolders[0],
        id: 1,
        name: 'Auth',
        children: [{ ...mockFolders[0], id: 2, name: 'Login', parentId: 1, children: [] }],
      },
    ];
    const rootTc: TestCase = { ...mockTestCase, id: 1, folderId: 1 };
    const nestedTc: TestCase = { ...mockTestCase, id: 2, title: 'Nested test', folderId: 2 };

    const perFolder = () =>
      mockListByFolder.mockImplementation((folderId: number) =>
        Promise.resolve({ data: folderId === 1 ? [rootTc] : [nestedTc] }),
      );

    const folderCheckbox = (name: string) =>
      screen.getByText(name).closest('div')!.querySelector('[role="checkbox"]') as HTMLElement;

    it('fetches unloaded test cases so a folder selection covers the whole branch', async () => {
      perFolder();
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      // "Login" is depth 1 — collapsed, never fetched.
      expect(mockListByFolder).not.toHaveBeenCalledWith(2, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' });

      fireEvent.click(screen.getByText('Auth'));

      // Selecting the branch must pull in the folder that was never opened,
      // or its test cases are silently missing from every bulk action.
      await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(2, { limit: 1000, page: 1, sortBy: 'sequence', sortDir: 'asc' }));
      await waitFor(() => expect(screen.getByText(/2 folders · 2 test cases selected/)).toBeTruthy());
    });

    it('marks ancestor folders partial when a single test case is ticked', async () => {
      perFolder();
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      fireEvent.click(screen.getByText('Login Test'));

      // No folder is *fully* selected, so the folder half is omitted entirely.
      await waitFor(() => expect(screen.getByText('1 test case selected')).toBeTruthy());
      expect(folderCheckbox('Auth').getAttribute('aria-checked')).toBe('mixed');
    });

    it('clicking a partial folder selects the rest of it', async () => {
      perFolder();
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      fireEvent.click(screen.getByText('Login Test'));
      await waitFor(() => expect(folderCheckbox('Auth').getAttribute('aria-checked')).toBe('mixed'));

      fireEvent.click(folderCheckbox('Auth'));

      await waitFor(() => expect(folderCheckbox('Auth').getAttribute('aria-checked')).toBe('true'));
      expect(screen.getByText(/2 folders · 2 test cases selected/)).toBeTruthy();
    });

    it('demotes a folder when one of its test cases is unticked, sparing it from bulk delete', async () => {
      perFolder();
      mockGetDeleteImpact.mockResolvedValue(noImpact);
      mockTrash.mockResolvedValue({ data: { trashBatchId: 'batch-1', count: 0 } });
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      fireEvent.click(screen.getByText('Auth'));
      await waitFor(() => expect(folderCheckbox('Auth').getAttribute('aria-checked')).toBe('true'));

      // Excluding one child must break the folder's "all of it" claim.
      fireEvent.click(screen.getByText('Login Test'));
      await waitFor(() => expect(folderCheckbox('Auth').getAttribute('aria-checked')).toBe('mixed'));

      fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect((screen.getByTestId('confirm-dialog-confirm') as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

      // Folder 2 is still wholly selected and goes; folder 1 is only partial, so
      // deleting it would have taken the test case the user just excluded.
      await waitFor(() => expect(mockTrash).toHaveBeenCalledTimes(1));
      const [, ids, , folderIds] = mockTrash.mock.calls[0];
      expect(folderIds).toEqual([2]);
      expect(ids).not.toContain(1);
    });

    it('disables the field editors when only folders are selected', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      render(<ProjectTree folders={nested} counts={{ 1: 0, 2: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(mockListByFolder).toHaveBeenCalled());

      fireEvent.click(screen.getByText('Auth'));

      await waitFor(() => expect(screen.getByText('2 folders selected')).toBeTruthy());
      expect(screen.getByRole('button', { name: 'Edit' }).hasAttribute('disabled')).toBe(true);
      // Folder moves and deletes still work without any test cases.
      expect(screen.getByRole('button', { name: 'Delete' }).hasAttribute('disabled')).toBe(false);
    });

    it('Select all shown picks up folders as well as test cases', async () => {
      perFolder();
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      fireEvent.click(screen.getByText('Login Test'));
      await waitFor(() => expect(screen.getByText('Select all shown')).toBeTruthy());
      fireEvent.click(screen.getByText('Select all shown'));

      await waitFor(() => expect(screen.getByText(/2 folders · 1 test case selected/)).toBeTruthy());
    });

    it('reports the selected test cases upward as full objects', async () => {
      perFolder();
      const onSelectedTestCasesChanged = vi.fn();
      render(
        <ProjectTree
          folders={nested}
          counts={{ 1: 1, 2: 1 }}
          projectId={1}
          onRefresh={mockOnRefresh}
          onSelectedTestCasesChanged={onSelectedTestCasesChanged}
        />,
      );
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      fireEvent.click(screen.getByText('Login Test'));

      // Full objects, not ids — the page hands these straight to the exporter.
      await waitFor(() =>
        expect(onSelectedTestCasesChanged).toHaveBeenLastCalledWith([
          expect.objectContaining({ id: 1, title: 'Login Test' }),
        ]),
      );

      fireEvent.click(screen.getByText('Login Test'));
      await waitFor(() => expect(onSelectedTestCasesChanged).toHaveBeenLastCalledWith([]));
    });

    it('does not fetch when selecting a folder while filtered', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue({
        data: [rootTc],
        meta: { page: 1, limit: 200, total: 1, pages: 1 },
      });
      render(<ProjectTree folders={nested} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      fireEvent.change(screen.getByPlaceholderText('Search test cases…'), { target: { value: 'login' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      mockListByFolder.mockClear();
      fireEvent.click(screen.getByText('Auth'));

      // The filter defines what exists on screen; fetching would select rows
      // the user deliberately filtered out.
      await waitFor(() => expect(screen.getByText(/selected/)).toBeTruthy());
      expect(mockListByFolder).not.toHaveBeenCalled();
    });
  });

  describe('collapse while filtered', () => {
    const nested: Folder[] = [
      {
        ...mockFolders[0],
        id: 1,
        name: 'Auth',
        children: [{ ...mockFolders[0], id: 2, name: 'Login', parentId: 1, children: [] }],
      },
    ];
    const match: TestCase = { ...mockTestCase, id: 9, title: 'Reset password', folderId: 2 };

    it('keeps the chevron working once a filter is applied', async () => {
      mockListByFolder.mockResolvedValue({ data: [] });
      mockSearch.mockResolvedValue({
        data: [match],
        meta: { page: 1, limit: 200, total: 1, pages: 1 },
      });
      render(<ProjectTree folders={nested} counts={{ 1: 0, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

      fireEvent.change(screen.getByPlaceholderText('Search test cases…'), { target: { value: 'reset' } });
      fireEvent.click(screen.getByRole('button', { name: 'Search' }));

      // Matches are revealed by default…
      await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());

      // …but the toggle still collapses, which it previously did not.
      fireEvent.click(screen.getAllByTitle('Collapse')[0]);
      await waitFor(() => expect(screen.queryByText('Reset password')).toBeNull());

      fireEvent.click(screen.getAllByTitle('Expand')[0]);
      await waitFor(() => expect(screen.getByText('Reset password')).toBeTruthy());
    });
  });

  describe('drag and drop', () => {
    // Auth ─┬─ Login          Archive (drop target, sibling of Auth)
    //       └─ "Login Test"
    const dndFolders: Folder[] = [
      {
        ...mockFolders[0],
        id: 1,
        name: 'Auth',
        children: [{ ...mockFolders[0], id: 2, name: 'Login', parentId: 1, children: [] }],
      },
      { ...mockFolders[0], id: 3, name: 'Archive', children: [] },
    ];

    /** jsdom/happy-dom don't implement DataTransfer, so hand-roll the bits the handlers touch. */
    const dataTransfer = () => ({ effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: vi.fn() });

    const dragRowOnto = (source: HTMLElement, target: HTMLElement) => {
      const dt = dataTransfer();
      fireEvent.dragStart(source, { dataTransfer: dt });
      fireEvent.dragOver(target, { dataTransfer: dt });
      fireEvent.drop(target, { dataTransfer: dt });
    };

    /** The draggable row wrapper for a folder/test-case label. */
    const rowFor = (label: string) => screen.getByText(label).closest('[draggable]') as HTMLElement;

    /** Only folder 1 ("Auth") holds a test case; the other folders are empty. */
    const onlyAuthHasTests = () =>
      mockListByFolder.mockImplementation((folderId: number) =>
        Promise.resolve({ data: folderId === 1 ? [mockTestCase] : [] }),
      );

    beforeEach(() => {
      mockFolderUpdate.mockResolvedValue({ data: {} });
      mockUpdate.mockResolvedValue({ data: {} });
    });

    it('moves only the dragged folder, not the branch selection it cascades to', async () => {
      onlyAuthHasTests();
      render(<ProjectTree folders={dndFolders} counts={{ 1: 1, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      // Clicking the row selects Auth *and* its whole branch — child folder and loaded test cases.
      fireEvent.click(screen.getByText('Auth'));
      await waitFor(() => expect(screen.getByText(/selected/i)).toBeTruthy());

      dragRowOnto(rowFor('Auth'), rowFor('Archive'));

      // Only Auth should be reparented; Login rides along on the server side.
      await waitFor(() => expect(mockFolderUpdate).toHaveBeenCalledWith(1, 1, { parentId: 3 }));
      expect(mockFolderUpdate).toHaveBeenCalledTimes(1);
      // The descendant test case must not be ripped out of Auth and dropped into Archive.
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('drags a single unselected folder on its own', async () => {
      render(<ProjectTree folders={dndFolders} counts={{ 1: 0, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Archive')).toBeTruthy());

      dragRowOnto(rowFor('Login'), rowFor('Archive'));

      await waitFor(() => expect(mockFolderUpdate).toHaveBeenCalledWith(1, 2, { parentId: 3 }));
      expect(mockFolderUpdate).toHaveBeenCalledTimes(1);
    });

    it('moves a test case into the folder it is dropped on', async () => {
      onlyAuthHasTests();
      render(<ProjectTree folders={dndFolders} counts={{ 1: 1, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

      dragRowOnto(rowFor('Login Test'), rowFor('Archive'));

      await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(1, { folderId: 3 }));
      expect(mockFolderUpdate).not.toHaveBeenCalled();
    });

    it('dropping a folder into its own descendant is a no-op', async () => {
      render(<ProjectTree folders={dndFolders} counts={{ 1: 0, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());

      dragRowOnto(rowFor('Auth'), rowFor('Login'));

      await waitFor(() => expect(mockOnRefresh).toHaveBeenCalled());
      expect(mockFolderUpdate).not.toHaveBeenCalled();
    });

    it('sets drag data so the drag survives spec-compliant browsers', async () => {
      render(<ProjectTree folders={dndFolders} counts={{ 1: 0, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Archive')).toBeTruthy());

      const dt = dataTransfer();
      fireEvent.dragStart(rowFor('Auth'), { dataTransfer: dt });
      expect(dt.setData).toHaveBeenCalled();
    });

    it('surfaces an error when the move fails instead of failing silently', async () => {
      mockFolderUpdate.mockRejectedValue(new Error('Move rejected by server'));
      render(<ProjectTree folders={dndFolders} counts={{ 1: 0, 2: 0, 3: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Archive')).toBeTruthy());

      dragRowOnto(rowFor('Login'), rowFor('Archive'));

      await waitFor(() => expect(screen.getByText(/Move rejected by server/)).toBeTruthy());
    });
  });

  it('renders no per-row delete button — only the split-view opener', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });

    render(
      <ProjectTree
        folders={mockFolders}
        counts={{ 1: 1 }}
        projectId={1}
        onRefresh={mockOnRefresh}
      />,
    );

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    // The hover delete sat right next to the split-view button and invited
    // misclicks; deleting now goes through bulk selection or the full page.
    expect(screen.queryByTitle('Delete test case')).toBeNull();
    expect(screen.getByTitle('Open in split view')).toBeTruthy();
  });

  describe('drag to reorder', () => {
    const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '' });
    const tcA = { ...mockTestCase, id: 1, title: 'Alpha', refId: 'TC-001', sequence: 1 };
    const tcB = { ...mockTestCase, id: 2, title: 'Beta', refId: 'TC-002', sequence: 2 };

    it('reorders within a folder in Manual sort via the reorder endpoint', async () => {
      mockListByFolder.mockResolvedValue({ data: [tcA, tcB] });
      mockReorderFolder.mockResolvedValue({ data: { reordered: 2 } });
      render(<ProjectTree folders={mockFolders} counts={{ 1: 2 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Beta')).toBeTruthy());

      const rowA = screen.getByText('Alpha').closest('div[draggable]')!;
      const rowB = screen.getByText('Beta').closest('div[draggable]')!;

      // happy-dom reports zero-height rects and a 0 clientY, which resolves to
      // the 'after' edge — so drag Alpha below Beta and expect [Beta, Alpha].
      fireEvent.dragStart(rowA, { dataTransfer: dataTransfer() });
      fireEvent.dragOver(rowB, { dataTransfer: dataTransfer() });
      fireEvent.drop(rowB, { dataTransfer: dataTransfer() });

      await waitFor(() => expect(mockReorderFolder).toHaveBeenCalledWith(1, [2, 1]));
      // Never a move — the same-folder drag means reorder, not reparent.
      expect(mockUpdate).not.toHaveBeenCalled();
    });

    it('keeps the move semantics for a drop coming from another folder', async () => {
      const parentAndChild: Folder[] = [
        {
          ...mockFolders[0],
          children: [{ ...mockFolders[0], id: 2, name: 'Nested', parentId: 1, children: [] }],
        },
      ];
      const inChild = { ...mockTestCase, id: 9, title: 'Elsewhere', refId: 'TC-009', folderId: 2 };
      mockListByFolder.mockImplementation(async (folderId: number) => ({
        data: folderId === 1 ? [tcA] : [inChild],
      }));
      mockUpdate.mockResolvedValue({ data: inChild });
      render(<ProjectTree folders={parentAndChild} counts={{ 1: 1, 2: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Alpha')).toBeTruthy());

      // Expand the child folder so its row renders.
      fireEvent.click(screen.getAllByTitle('Expand')[0]);
      await waitFor(() => expect(screen.getByText('Elsewhere')).toBeTruthy());

      const rowElsewhere = screen.getByText('Elsewhere').closest('div[draggable]')!;
      const rowAlpha = screen.getByText('Alpha').closest('div[draggable]')!;

      fireEvent.dragStart(rowElsewhere, { dataTransfer: dataTransfer() });
      fireEvent.dragOver(rowAlpha, { dataTransfer: dataTransfer(), clientY: -1 });
      fireEvent.drop(rowAlpha, { dataTransfer: dataTransfer(), clientY: -1 });

      // Cross-folder: still "move into Alpha's folder", appended at the end.
      await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith(9, { folderId: 1 }));
      expect(mockReorderFolder).not.toHaveBeenCalled();
    });

    it('shows the sort control with Manual as the default', async () => {
      render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
      await waitFor(() => expect(screen.getByText('Manual')).toBeTruthy());
      // Reversing a hand-made order is meaningless, so Manual hides the toggle.
      expect(screen.queryByLabelText('Sort descending')).toBeNull();
    });
  });
});
