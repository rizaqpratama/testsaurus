import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ProjectTree from './ProjectTree';
import type { Folder, TestCase } from '@/types';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const { mockDelete, mockListByFolder, mockCreate, mockUpdate, mockSearch } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockListByFolder: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockSearch: vi.fn(),
}));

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
    listByFolder: mockListByFolder,
    create: mockCreate,
    update: mockUpdate,
    search: mockSearch,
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

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({
    openSplitView: vi.fn(),
  })),
}));

vi.mock('@/components/ai/GenerateFromJiraModal', () => ({
  default: vi.fn(({ open, onClose }) =>
    open ? <div data-testid="generate-modal"><button onClick={onClose}>Close</button></div> : null
  ),
}));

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

  it('renders folder tree header', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getAllByText('Folders')[0]).toBeTruthy();
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 }));
  });

  it('renders folders', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getByText('Auth')).toBeTruthy();
  });

  it('lazily loads and renders test cases when a depth-0 folder auto-expands', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);

    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 });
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

  it('has Generate button', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    expect(screen.getAllByText('Generate')[0]).toBeTruthy();
  });

  it('shows test case refId', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('TC-001')).toBeTruthy());
  });

  it('opens generate modal from Generate button', () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    fireEvent.click(screen.getAllByText('Generate')[0]);
    expect(screen.getByTestId('generate-modal')).toBeTruthy();
  });

  it('shows and clears selection bar when selecting a folder with no test cases', async () => {
    render(<ProjectTree folders={mockFolders} counts={{ 1: 0 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(mockListByFolder).toHaveBeenCalled());

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[0]);
    expect(screen.getByText(/item.*selected/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('1 item selected')).toBeNull();
  });

  it('selecting a folder selects its branch and enables coverage action', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[0]);
    expect(screen.getByRole('button', { name: 'Coverage…' }).hasAttribute('disabled')).toBe(false);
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

    mockFolderDelete.mockResolvedValue(undefined);

    render(<ProjectTree folders={nestedFolders} counts={{}} projectId={1} onRefresh={mockOnRefresh} />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(mockFolderDelete).toHaveBeenCalledTimes(1);
      expect(mockOnRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('confirm-dialog-confirm')).toBeNull();
    });
  });

  it('enables coverage action when test case is selected', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    render(<ProjectTree folders={mockFolders} counts={{ 1: 1 }} projectId={1} onRefresh={mockOnRefresh} />);
    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[1]);
    expect(screen.getByRole('button', { name: 'Coverage…' }).hasAttribute('disabled')).toBe(false);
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
    expect(mockListByFolder).toHaveBeenCalledWith(1, { limit: 1000 });

    // Buttons in DOM order: [0] Auth folder checkbox, [1] Login folder checkbox, [2] Login Test tc checkbox.
    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[2]);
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
        expect(mockSearch).toHaveBeenCalledWith({ projectId: 1, page: 1, limit: 200, q: 'reset' }),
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
    expect(mockListByFolder).not.toHaveBeenCalledWith(2, { limit: 1000 });

    fireEvent.click(login);
    expect(screen.getByText(/item.*selected/i)).toBeTruthy();
    // Still collapsed — a row click must not expand.
    expect(mockListByFolder).not.toHaveBeenCalledWith(2, { limit: 1000 });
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

    await waitFor(() => expect(mockListByFolder).toHaveBeenCalledWith(2, { limit: 1000 }));
    expect(screen.queryByText(/selected/i)).toBeNull();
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
      expect(screen.getByText(/selected/i)).toBeTruthy();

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

  it('notifies onCountsChanged with updated counts when a test case is deleted', async () => {
    mockListByFolder.mockResolvedValue({ data: [mockTestCase] });
    mockDelete.mockResolvedValue(undefined);
    mockGetTestCaseCounts.mockResolvedValue({ data: { 1: 0 } });
    const onCountsChanged = vi.fn();

    render(
      <ProjectTree
        folders={mockFolders}
        counts={{ 1: 1 }}
        projectId={1}
        onRefresh={mockOnRefresh}
        onCountsChanged={onCountsChanged}
      />,
    );

    await waitFor(() => expect(screen.getByText('Login Test')).toBeTruthy());
    // Initial seed from the `counts` prop is pushed up immediately.
    expect(onCountsChanged).toHaveBeenCalledWith({ 1: 1 });

    fireEvent.click(screen.getByTitle('Delete test case'));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(1));
    // After the test-case-only delete, the hook's refreshed counts must reach the page callback too.
    await waitFor(() => expect(onCountsChanged).toHaveBeenCalledWith({ 1: 0 }));
  });
});
