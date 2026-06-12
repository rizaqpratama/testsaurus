import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import FolderDetail from './FolderDetail';

const {
  mockOpenModal,
  mockPush,
  mockRefresh,
  mockFolderUpdate,
  mockTestCaseCreate,
  mockGetEntityActors,
} = vi.hoisted(() => ({
  mockOpenModal: vi.fn(),
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
  mockFolderUpdate: vi.fn(),
  mockTestCaseCreate: vi.fn(),
  mockGetEntityActors: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: any) => <a href={href}>{children}</a>,
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    return function MockGherkinEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
      return (
        <textarea
          aria-label="Mock Gherkin Editor"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      );
    };
  },
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (state: { openModal: typeof mockOpenModal }) => unknown) =>
    selector({ openModal: mockOpenModal }),
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    update: mockFolderUpdate,
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    create: mockTestCaseCreate,
  },
}));

vi.mock('@/lib/api/audit-logs', () => ({
  auditLogsApi: {
    getEntityActors: mockGetEntityActors,
  },
}));

function makeFolder() {
  return {
    id: 11,
    name: 'Checkout',
    description: 'Folder description',
    background: 'Background: precondition',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-02T00:00:00.000Z',
    parent: { id: 5, name: 'Payments' },
    children: [{ id: 12, name: 'Refunds' }],
  } as any;
}

function makeTestCases() {
  return [
    {
      id: 21,
      title: 'Should pay with valid card',
      status: 'active',
      priority: 'high',
      automationTestCoverage: 'manual',
      updatedAt: '2026-05-03T00:00:00.000Z',
      tags: [],
      refId: 'TC-21',
    },
  ] as any;
}

describe('FolderDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetEntityActors.mockResolvedValue({ data: {} });
    mockFolderUpdate.mockResolvedValue({ data: makeFolder() });
    mockTestCaseCreate.mockResolvedValue({ data: {} });
  });

  afterEach(cleanup);

  it('renders folder metadata and counts', async () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={vi.fn()}
      />
    );

    expect(screen.getByRole('heading', { name: 'Checkout' })).toBeTruthy();
    expect(screen.getByText('Subfolders:')).toBeTruthy();
    expect(screen.getByText('Test cases:')).toBeTruthy();
    expect(screen.getByText('Should pay with valid card')).toBeTruthy();

    await waitFor(() => {
      expect(mockGetEntityActors).toHaveBeenCalledWith(7, 'Folder', 11);
    });
  });

  it('opens edit-folder modal from header edit button', () => {
    const folder = makeFolder();
    render(
      <FolderDetail
        folder={folder}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit folder name' }));

    expect(mockOpenModal).toHaveBeenCalledWith('edit-folder', { projectId: 7, folder });
  });

  it('opens create-folder modal from actions menu', () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Folder' }));

    expect(mockOpenModal).toHaveBeenCalledWith('create-folder', { projectId: 7, parentId: 11 });
  });

  it('shows validation error when importing non-feature file', async () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Import .feature' }));

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const invalidFile = new File(['content'], 'bad.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [invalidFile] } });

    await waitFor(() => {
      expect(screen.getByText('Only .feature files are supported.')).toBeTruthy();
    });
  });

  it('opens move and generate modals from actions menu', () => {
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect(mockOpenModal).toHaveBeenCalledWith('move-item', { itemType: 'folder', itemId: 11, projectId: 7, excludeFolderId: 11 });

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Generate' }));
    expect(mockOpenModal).toHaveBeenCalledWith('generate-from-jira', { projectId: 7, folderId: 11 });
  });

  it('saves folder description', async () => {
    const onFolderUpdated = vi.fn();
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={onFolderUpdated}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    fireEvent.change(screen.getByPlaceholderText('Write a description using Markdown...'), {
      target: { value: 'Updated description' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);

    await waitFor(() => {
      expect(mockFolderUpdate).toHaveBeenCalledWith(7, 11, { description: 'Updated description' });
    });
    expect(onFolderUpdated).toHaveBeenCalled();
  });

  it('saves folder background', async () => {
    const onFolderUpdated = vi.fn();
    render(
      <FolderDetail
        folder={makeFolder()}
        testCases={makeTestCases()}
        projectId={7}
        onFolderUpdated={onFolderUpdated}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[1]);
    fireEvent.change(screen.getByLabelText('Mock Gherkin Editor'), {
      target: { value: 'Background: updated precondition' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockFolderUpdate).toHaveBeenCalledWith(7, 11, { background: 'Background: updated precondition' });
    });
    expect(onFolderUpdated).toHaveBeenCalled();
  });
});
