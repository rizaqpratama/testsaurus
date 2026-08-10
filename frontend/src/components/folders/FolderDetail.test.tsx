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

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, description, onConfirm, onCancel }: any) =>
    open ? (
      <div>
        <div>{title}</div>
        <div>{description}</div>
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="button" onClick={onConfirm}>Confirm delete</button>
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
    fireEvent.click(await screen.findByText('Confirm delete'));

    await waitFor(() => expect(mockFoldersDelete).toHaveBeenCalledWith(6, 3321));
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
