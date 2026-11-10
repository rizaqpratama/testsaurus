import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import FolderDetail from './FolderDetail';

const {
  mockRouterPush,
  mockRouterRefresh,
  mockFoldersDelete,
  mockAuditGetEntityActors,
  mockOpenModal,
  mockRefreshFolders,
  mockBulkActionBarProps,
} = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
  mockRouterRefresh: vi.fn(),
  mockFoldersDelete: vi.fn(),
  mockAuditGetEntityActors: vi.fn(),
  mockOpenModal: vi.fn(),
  mockRefreshFolders: vi.fn(),
  mockBulkActionBarProps: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockRouterPush, refresh: mockRouterRefresh }),
}));

vi.mock('next/dynamic', () => ({
  default: () => () => null,
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: any) => <a href={href} {...props}>{children}</a>,
}));

vi.mock('react-markdown', () => ({
  default: ({ children }: any) => <>{children}</>,
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    update: vi.fn(),
    delete: (...args: unknown[]) => mockFoldersDelete(...args),
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    create: vi.fn(),
  },
}));

vi.mock('@/lib/api/audit-logs', () => ({
  auditLogsApi: {
    getEntityActors: (...args: unknown[]) => mockAuditGetEntityActors(...args),
  },
}));

vi.mock('@/components/ui/Badge', () => ({
  default: ({ label }: any) => <span>{label}</span>,
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, ...props }: any) => <button type="button" onClick={onClick} {...props}>{children}</button>,
}));

vi.mock('@/components/ui/Modal', () => ({
  default: ({ open, children }: any) => (open ? <div>{children}</div> : null),
}));

vi.mock('@/components/test-cases/DeleteTestCasesDialog', () => ({
  default: ({ target, onClose, onDeleted }: any) =>
    target ? (
      <div data-testid="delete-dialog" data-target={JSON.stringify(target)}>
        <button onClick={onClose}>Cancel</button>
        <button onClick={() => onDeleted({ count: 1 })}>Confirm delete</button>
      </div>
    ) : null,
}));

vi.mock('@/components/test-cases/BulkActionBar', () => ({
  default: (props: any) => {
    mockBulkActionBarProps(props);
    return null;
  },
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: any) => selector({
    openModal: mockOpenModal,
    refreshFolders: mockRefreshFolders,
  }),
}));

function makeFolder(overrides: Record<string, unknown> = {}) {
  return {
    id: 3321,
    name: 'Folder Under Test',
    description: '',
    background: '',
    projectId: 6,
    testSuiteId: 1,
    parentId: 99,
    parent: { id: 99, name: 'Parent Folder' },
    children: [],
    position: 0,
    createdAt: '2026-07-07T00:00:00.000Z',
    updatedAt: '2026-07-07T00:00:00.000Z',
    ...overrides,
  } as any;
}

describe('FolderDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFoldersDelete.mockResolvedValue(undefined);
    mockAuditGetEntityActors.mockResolvedValue({ data: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows delete inside the actions menu', async () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={[]}
        projectId={6}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByText('Actions'));

    expect(await screen.findByText('Delete')).toBeTruthy();
  });

  it('deletes the folder and calls the delete callback after confirmation', async () => {
    const onFolderDeleted = vi.fn();
    const folder = makeFolder();

    render(
      <FolderDetail
        folder={folder}
        testCases={[]}
        projectId={6}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={onFolderDeleted}
      />,
    );

    fireEvent.click(screen.getAllByText('Actions')[0]);
    fireEvent.click(await screen.findByText('Delete'));
    const dialog = await screen.findByTestId('delete-dialog');
    expect(JSON.parse(dialog.dataset.target!)).toEqual({ kind: 'folder', folderId: 3321, folderName: folder.name });
    fireEvent.click(await screen.findByText('Confirm delete'));

    await waitFor(() => expect(onFolderDeleted).toHaveBeenCalledWith(folder));
    expect(mockRefreshFolders).toHaveBeenCalled();
    expect(onFolderDeleted).toHaveBeenCalledWith(folder);
  });

  it('reports the count including subfolders, separately from the list count', () => {
    render(
      <FolderDetail
        folder={makeFolder({ children: [{ id: 44, name: 'Nested', children: [] }] })}
        testCases={[{ id: 1, title: 'A' } as any, { id: 2, title: 'B' } as any]}
        projectId={6}
        totalCounts={{ 3321: 9, 44: 7 }}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={vi.fn()}
      />,
    );

    expect(screen.getByText('Test cases (incl. subfolders):')).toBeTruthy();
    expect(screen.getByText('9')).toBeTruthy();
    // The list header stays the folder's own cases — that is what it renders.
    expect(screen.getByText('(2)')).toBeTruthy();
    // Each subfolder card carries its own rolled-up total.
    expect(screen.getByTitle('7 test cases including subfolders')).toBeTruthy();
  });

  it('follows the copies to the folder they were duplicated into', () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={[]}
        projectId={6}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={vi.fn()}
      />,
    );

    const { onDuplicated } = mockBulkActionBarProps.mock.calls.at(-1)![0];
    onDuplicated(44);

    expect(mockRouterPush).toHaveBeenCalledWith('/projects/6/folders/44');
  });

  it('stays put when the copies landed in the folder already on screen', () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={[]}
        projectId={6}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={vi.fn()}
      />,
    );

    const { onDuplicated } = mockBulkActionBarProps.mock.calls.at(-1)![0];
    onDuplicated(3321); // the folder this screen is showing

    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  describe('drag to reorder', () => {
    const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '' });
    const cases = [
      { id: 1, title: 'Alpha', refId: 'TC-001', tags: [], updatedAt: '2026-01-01', priority: 'medium', status: 'draft', automationTestCoverage: 'manual' },
      { id: 2, title: 'Beta', refId: 'TC-002', tags: [], updatedAt: '2026-01-01', priority: 'medium', status: 'draft', automationTestCoverage: 'manual' },
    ] as any[];

    const renderWithReorder = (overrides: Record<string, unknown> = {}) => {
      const onReorder = vi.fn();
      render(
        <FolderDetail
          folder={makeFolder()}
          testCases={cases}
          projectId={6}
          sort={{ sortBy: 'sequence', sortDir: 'asc' }}
          onSortChange={vi.fn()}
          onReorder={onReorder}
          onFolderUpdated={vi.fn()}
          onFolderDeleted={vi.fn()}
          {...overrides}
        />,
      );
      return onReorder;
    };

    it('hands back the full list in its new order after a drop', () => {
      const onReorder = renderWithReorder();

      const rowA = screen.getByText('Alpha').closest('div[draggable="true"]')!;
      const rowB = screen.getByText('Beta').closest('div[draggable="true"]')!;

      // Zero-height rects in happy-dom resolve to the 'after' edge.
      fireEvent.dragStart(rowA, { dataTransfer: dataTransfer() });
      fireEvent.dragOver(rowB, { dataTransfer: dataTransfer() });
      fireEvent.drop(rowB, { dataTransfer: dataTransfer() });

      expect(onReorder).toHaveBeenCalledWith([
        expect.objectContaining({ id: 2 }),
        expect.objectContaining({ id: 1 }),
      ]);
    });

    it('drags the whole selection as one block when the grabbed row is selected', () => {
      const three = [
        ...cases,
        { id: 3, title: 'Gamma', refId: 'TC-003', tags: [], updatedAt: '2026-01-01', priority: 'medium', status: 'draft', automationTestCoverage: 'manual' },
      ] as any[];
      const onReorder = renderWithReorder({ testCases: three });

      // Select Alpha and Beta via their row checkboxes.
      const selectButtons = screen.getAllByTitle('Select');
      fireEvent.click(selectButtons[0]);
      fireEvent.click(selectButtons[1]);

      const rowA = screen.getByText('Alpha').closest('div[draggable="true"]')!;
      const rowC = screen.getByText('Gamma').closest('div[draggable="true"]')!;

      // Grab Alpha (selected) and drop below Gamma — Beta must come along.
      fireEvent.dragStart(rowA, { dataTransfer: dataTransfer() });
      fireEvent.dragOver(rowC, { dataTransfer: dataTransfer() });
      fireEvent.drop(rowC, { dataTransfer: dataTransfer() });

      expect(onReorder).toHaveBeenCalledWith([
        expect.objectContaining({ id: 3 }),
        expect.objectContaining({ id: 1 }),
        expect.objectContaining({ id: 2 }),
      ]);
    });

    it('drags only the grabbed row when it is not part of the selection', () => {
      const three = [
        ...cases,
        { id: 3, title: 'Gamma', refId: 'TC-003', tags: [], updatedAt: '2026-01-01', priority: 'medium', status: 'draft', automationTestCoverage: 'manual' },
      ] as any[];
      const onReorder = renderWithReorder({ testCases: three });

      // Beta is selected, but the drag starts on Alpha.
      fireEvent.click(screen.getAllByTitle('Select')[1]);

      const rowA = screen.getByText('Alpha').closest('div[draggable="true"]')!;
      const rowC = screen.getByText('Gamma').closest('div[draggable="true"]')!;

      fireEvent.dragStart(rowA, { dataTransfer: dataTransfer() });
      fireEvent.dragOver(rowC, { dataTransfer: dataTransfer() });
      fireEvent.drop(rowC, { dataTransfer: dataTransfer() });

      expect(onReorder).toHaveBeenCalledWith([
        expect.objectContaining({ id: 2 }),
        expect.objectContaining({ id: 3 }),
        expect.objectContaining({ id: 1 }),
      ]);
    });

    it('is inert while a search filter narrows the list', () => {
      const onReorder = renderWithReorder();

      fireEvent.change(screen.getByPlaceholderText('Search test cases…'), { target: { value: 'Alpha' } });

      // A filtered list has gaps — an index-based reorder would scramble the
      // hidden rows, so the rows stop being draggable entirely.
      expect(screen.getByText('Alpha').closest('div[draggable="true"]')).toBeNull();
      expect(onReorder).not.toHaveBeenCalled();
    });

    it('is inert outside Manual sort', () => {
      const onReorder = renderWithReorder({ sort: { sortBy: 'title', sortDir: 'asc' } });

      expect(screen.getByText('Alpha').closest('div[draggable="true"]')).toBeNull();
      expect(onReorder).not.toHaveBeenCalled();
    });
  });

  it('falls back to the folder’s own cases when the roll-up is unavailable', () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={[{ id: 1, title: 'A' } as any]}
        projectId={6}
        onFolderUpdated={vi.fn()}
        onFolderDeleted={vi.fn()}
      />,
    );

    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
  });
});
