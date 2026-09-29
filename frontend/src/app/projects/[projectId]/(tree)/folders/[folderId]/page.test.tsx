import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import FolderDetailPage from './page';
import { clearFolderPathCache } from '@/hooks/useFolderPath';

const {
  mockRouterPush,
  mockFoldersGet,
  mockFoldersGetTree,
  mockFoldersGetCounts,
  mockTestCasesListByFolder,
  mockUseAppStore,
  mockFolderDetailProps,
} = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
  mockFoldersGet: vi.fn(),
  mockFoldersGetTree: vi.fn(),
  mockFoldersGetCounts: vi.fn(),
  mockTestCasesListByFolder: vi.fn(),
  mockUseAppStore: vi.fn(),
  mockFolderDetailProps: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush }),
  useParams: () => ({ projectId: '1', folderId: '10' }),
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    get: (...args: unknown[]) => mockFoldersGet(...args),
    getTree: (...args: unknown[]) => mockFoldersGetTree(...args),
    getTestCaseCounts: (...args: unknown[]) => mockFoldersGetCounts(...args),
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    listByFolder: (...args: unknown[]) => mockTestCasesListByFolder(...args),
  },
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: any) => mockUseAppStore(selector),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner">Loading...</div>,
}));

vi.mock('@/components/folders/FolderDetail', () => ({
  default: (props: any) => {
    mockFolderDetailProps(props);
    const { folder, testCases, projectId, onFolderDeleted } = props;
    return (
    <div data-testid="folder-detail">
      <span>{folder.name}</span>
      <span>{testCases.length} test cases</span>
      <span>project {projectId}</span>
      <button type="button" onClick={() => onFolderDeleted(folder)}>Delete folder</button>
    </div>
    );
  },
}));

function makeFolder(overrides: Partial<{ id: number; name: string; parent: any; parentId: number }> = {}) {
  return {
    id: 10,
    name: 'Smoke Tests',
    parent: undefined,
    parentId: null,
    ...overrides,
  } as any;
}

function makeTestCase(overrides: Partial<{ id: number; title: string }> = {}) {
  return {
    id: 1,
    title: 'Login works',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  clearFolderPathCache();
  mockUseAppStore.mockReturnValue(0); // foldersVersion
  mockFoldersGet.mockResolvedValue({ data: makeFolder() });
  mockFoldersGetTree.mockResolvedValue({
    data: [{ id: 7, name: 'Parent Folder', children: [{ id: 10, name: 'Smoke Tests', children: [] }] }],
  });
  mockFoldersGetCounts.mockResolvedValue({ data: { 7: 2, 10: 1 } });
  mockTestCasesListByFolder.mockResolvedValue({ data: [makeTestCase()] });
});

afterEach(() => {
  cleanup();
});

describe('FolderDetailPage', () => {
  describe('loading state', () => {
    it('shows spinner while loading', () => {
      mockFoldersGet.mockReturnValue(new Promise(() => {}));
      render(<FolderDetailPage />);
      expect(screen.getByTestId('spinner')).toBeTruthy();
    });
  });

  describe('folder detail', () => {
    it('renders folder detail component with folder data', async () => {
      render(<FolderDetailPage />);
      expect(await screen.findByTestId('folder-detail')).toBeTruthy();
      expect(screen.getAllByText('Smoke Tests').length).toBeGreaterThanOrEqual(1);
    });

    it('renders test cases count', async () => {
      render(<FolderDetailPage />);
      expect(await screen.findByText('1 test cases')).toBeTruthy();
    });

    it('passes project id to folder detail', async () => {
      render(<FolderDetailPage />);
      expect(await screen.findByText('project 1')).toBeTruthy();
    });

    it('renders breadcrumb with folder name', async () => {
      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');
      expect(screen.getByRole('link', { name: 'Test Cases' })).toBeTruthy();
      expect(screen.getByText((_, el) => el?.textContent === 'Smoke Tests' && el.classList.contains('truncate'))).toBeTruthy();
    });

    it('links the breadcrumb to every ancestor folder', async () => {
      mockFoldersGet.mockResolvedValue({ data: makeFolder({ parentId: 7 }) });

      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');

      const ancestor = await screen.findByRole('link', { name: 'Parent Folder' });
      expect(ancestor.getAttribute('href')).toBe('/projects/1/folders/7');
    });
  });

  describe('navigation', () => {
    it('points the breadcrumb root at the project test cases', async () => {
      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');
      expect(screen.getByRole('link', { name: 'Test Cases' }).getAttribute('href')).toBe(
        '/projects/1/test-cases',
      );
    });

    it('redirects to the parent folder after deleting a nested folder', async () => {
      mockFoldersGet.mockResolvedValue({ data: makeFolder({ parent: { id: 7, name: 'Parent Folder' } }) });

      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');

      fireEvent.click(screen.getByText('Delete folder'));

      expect(mockRouterPush).toHaveBeenCalledWith('/projects/1/folders/7');
    });

    it('redirects to test cases after deleting a root folder', async () => {
      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');

      fireEvent.click(screen.getByText('Delete folder'));

      expect(mockRouterPush).toHaveBeenCalledWith('/projects/1/test-cases');
    });
  });

  describe('data fetching', () => {
    it('calls foldersApi.get with project and folder id', async () => {
      render(<FolderDetailPage />);
      await waitFor(() => expect(mockFoldersGet).toHaveBeenCalledWith(1, 10));
    });

    it('calls testCasesApi.listByFolder with folder id', async () => {
      render(<FolderDetailPage />);
      await waitFor(() => expect(mockTestCasesListByFolder).toHaveBeenCalledWith(10, { limit: 500, sortBy: 'sequence', sortDir: 'asc' }));
    });

    it('hands FolderDetail counts rolled up over the subtree', async () => {
      render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');
      // Parent Folder holds 2 of its own plus the 1 in Smoke Tests.
      await waitFor(() =>
        expect(mockFolderDetailProps).toHaveBeenCalledWith(
          expect.objectContaining({ totalCounts: { 7: 3, 10: 1 } }),
        ),
      );
    });

    it('still renders when the count lookup fails', async () => {
      mockFoldersGetCounts.mockRejectedValue(new Error('down'));
      render(<FolderDetailPage />);
      expect(await screen.findByTestId('folder-detail')).toBeTruthy();
      expect(mockFolderDetailProps).toHaveBeenCalledWith(
        expect.objectContaining({ totalCounts: {} }),
      );
    });
  });

  describe('reactivity', () => {
    it('refetches when foldersVersion changes', async () => {
      mockUseAppStore.mockReturnValue(0);
      const { rerender } = render(<FolderDetailPage />);
      await waitFor(() => expect(mockFoldersGet).toHaveBeenCalledTimes(1));

      mockUseAppStore.mockReturnValue(1);
      rerender(<FolderDetailPage />);
      await waitFor(() => expect(mockFoldersGet).toHaveBeenCalledTimes(2));
    });

    it('keeps the folder detail mounted while the same folder refetches', async () => {
      mockUseAppStore.mockReturnValue(0);
      const { rerender } = render(<FolderDetailPage />);
      await screen.findByTestId('folder-detail');

      let resolveList: (value: { data: ReturnType<typeof makeTestCase>[] }) => void = () => {};
      mockTestCasesListByFolder.mockReturnValue(
        new Promise((resolve) => {
          resolveList = resolve;
        }),
      );
      mockUseAppStore.mockReturnValue(1);
      rerender(<FolderDetailPage />);

      expect(screen.queryByTestId('spinner')).toBeNull();
      expect(screen.getByTestId('folder-detail')).toBeTruthy();

      resolveList({ data: [makeTestCase(), makeTestCase({ id: 2, title: 'Second' })] });
      await waitFor(() => expect(screen.getByText('2 test cases')).toBeTruthy());
    });
  });
});
