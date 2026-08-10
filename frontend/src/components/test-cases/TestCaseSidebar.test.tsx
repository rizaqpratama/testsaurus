import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import TestCaseSidebar from './TestCaseSidebar';

const { mockList } = vi.hoisted(() => ({
  mockList: vi.fn(),
}));

const { mockGetTree, mockGetCounts } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockGetCounts: vi.fn(),
}));

/**
 * A minimal stand-in for the real store's expansion slice. The sidebar is the
 * component under test precisely because it must survive being unmounted, so
 * the mock has to hold state outside the component like the store does.
 */
const { storeState } = vi.hoisted(() => ({
  storeState: {
    expandedFolderIds: {} as Record<number, number[]>,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/projects/1/test-cases',
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: { list: mockList },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree, getTestCaseCounts: mockGetCounts },
}));

vi.mock('@/lib/useProjectScope', () => ({
  useHasScope: vi.fn(() => true),
}));

vi.mock('@/lib/scopes', () => ({
  Scope: {
    WRITE_FOLDERS: 'write:folders',
    WRITE_TEST_CASES: 'write:test-cases',
  },
}));

vi.mock('@/store', async () => {
  const { useSyncExternalStore } = await import('react');
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => { listeners.delete(l); };
  };

  const setFolderExpanded = (projectId: number, folderId: number, expanded: boolean) => {
    const current = storeState.expandedFolderIds[projectId] ?? [];
    storeState.expandedFolderIds = {
      ...storeState.expandedFolderIds,
      [projectId]: expanded ? [...current, folderId] : current.filter((id) => id !== folderId),
    };
    emit();
  };
  const expandFolders = (projectId: number, folderIds: number[]) => {
    const current = storeState.expandedFolderIds[projectId] ?? [];
    const missing = folderIds.filter((id) => !current.includes(id));
    if (missing.length === 0) return;
    storeState.expandedFolderIds = {
      ...storeState.expandedFolderIds,
      [projectId]: [...current, ...missing],
    };
    emit();
  };

  const snapshot = () => storeState.expandedFolderIds;

  return {
    useAppStore: () => {
      const expandedFolderIds = useSyncExternalStore(subscribe, snapshot, snapshot);
      return {
        openModal: vi.fn(),
        foldersVersion: 1,
        testSuitesVersion: 1,
        userReady: true,
        selectedTestSuiteIds: { 1: 1 },
        setSelectedTestSuiteId: vi.fn(),
        expandedFolderIds,
        setFolderExpanded,
        expandFolders,
      };
    },
  };
});

const mockSuites = [
  { id: 1, name: 'Default Suite', isDefault: true },
];

const mockFolders = [
  {
    id: 1,
    name: 'Auth',
    projectId: 1,
    children: [],
  },
];

const nestedFolders = [
  {
    id: 1,
    name: 'Auth',
    projectId: 1,
    children: [
      { id: 2, name: 'Login', projectId: 1, children: [] },
    ],
  },
];

describe('TestCaseSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storeState.expandedFolderIds = {};
    mockList.mockResolvedValue({ data: mockSuites });
    mockGetTree.mockResolvedValue({ data: mockFolders });
    mockGetCounts.mockResolvedValue({ data: {} });
  });

  afterEach(cleanup);

  it('renders sidebar header', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Manage TCs' })).toBeTruthy();
    });
  });

  it('renders folder tree', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Auth')).toBeTruthy();
    });
  });

  it('shows empty state when no folders', async () => {
    mockGetTree.mockResolvedValue({ data: [] });
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('No folders yet')).toBeTruthy();
    });
  });

  it('has an Add Root Directory button', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      const addRootButtons = screen.getAllByTitle('Add Root Directory');
      expect(addRootButtons.length).toBeGreaterThan(0);
    });
  });

  it('has no new test case button', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    expect(screen.queryByTitle('New test case')).toBeNull();
  });

  it('links each folder row to its folder page', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    expect(screen.getByText('Auth').closest('a')?.getAttribute('href')).toBe('/projects/1/folders/1');
  });

  it('shows a count that includes subfolders', async () => {
    mockGetTree.mockResolvedValue({ data: nestedFolders });
    mockGetCounts.mockResolvedValue({ data: { 1: 3, 2: 4 } });
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    // 3 of its own plus 4 in Login.
    expect(screen.getByTitle('7 test cases including subfolders')).toBeTruthy();
  });

  it('omits the count for folders with nothing under them', async () => {
    mockGetCounts.mockResolvedValue({ data: {} });
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    expect(screen.queryByTitle(/test cases? including subfolders/)).toBeNull();
  });

  it('keeps folders expanded across a remount', async () => {
    mockGetTree.mockResolvedValue({ data: nestedFolders });
    const first = render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Auth')).toBeTruthy());
    expect(screen.queryByText('Login')).toBeNull();

    const chevron = screen.getByText('Auth').closest('a')!.querySelector('button')!;
    fireEvent.click(chevron);
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());

    first.unmount();
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());
  });
});
