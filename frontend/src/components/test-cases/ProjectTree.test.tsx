import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import ProjectTree from './ProjectTree';
import type { Folder, TestCase } from '@/types';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const { mockDelete, mockListByFolder, mockCreate, mockUpdate } = vi.hoisted(() => ({
  mockDelete: vi.fn(),
  mockListByFolder: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
}));

const { mockFolderCreate, mockFolderDelete, mockFolderUpdate } = vi.hoisted(() => ({
  mockFolderCreate: vi.fn(),
  mockFolderDelete: vi.fn(),
  mockFolderUpdate: vi.fn(),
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
  },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: {
    create: mockFolderCreate,
    delete: mockFolderDelete,
    update: mockFolderUpdate,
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

vi.mock('@/components/folders/FolderForm', () => ({
  default: vi.fn(({ onSuccess, onCancel }) => (
    <div data-testid="folder-form">
      <button onClick={onSuccess}>Create Folder</button>
      <button onClick={onCancel}>Cancel</button>
    </div>
  )),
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

const mockTestCases: TestCase[] = [
  {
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
  },
];

describe('ProjectTree', () => {
  const mockOnRefresh = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: [] });
    mockListByFolder.mockResolvedValue({ data: [] });
  });

  afterEach(cleanup);

  it('renders folder tree header', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getAllByText('Folders')[0]).toBeTruthy();
  });

  it('renders folders', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getByText('Auth')).toBeTruthy();
  });

  it('renders test cases in folders', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getByText('Login Test')).toBeTruthy();
  });

  it('shows empty state when no folders', () => {
    render(
      <ProjectTree
        folders={[]}
        testCases={[]}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getByText('No folders yet')).toBeTruthy();
  });

  it('has New Folder button', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getAllByText('New Folder')[0]).toBeTruthy();
  });

  it('has Generate button', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getAllByText('Generate')[0]).toBeTruthy();
  });

  it('shows test case refId', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    expect(screen.getByText('TC-001')).toBeTruthy();
  });

  it('opens root folder form from New Folder', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    fireEvent.click(screen.getAllByText('New Folder')[0]);
    expect(screen.getByTestId('folder-form')).toBeTruthy();
  });

  it('opens generate modal from Generate button', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    fireEvent.click(screen.getAllByText('Generate')[0]);
    expect(screen.getByTestId('generate-modal')).toBeTruthy();
  });

  it('shows and clears selection bar when selecting a folder with no test cases', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={[]}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[0]);
    expect(screen.getByText(/item.*selected/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByText('1 item selected')).toBeNull();
  });

  it('calls refresh when root folder form succeeds', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );
    fireEvent.click(screen.getAllByText('New Folder')[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Create Folder' }));
    expect(mockOnRefresh).toHaveBeenCalled();
  });

  it('selecting a folder selects its branch and enables coverage action', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );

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

    render(
      <ProjectTree
        folders={nestedFolders}
        testCases={[]}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'Select' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(mockFolderDelete).toHaveBeenCalledTimes(1);
      expect(mockOnRefresh).toHaveBeenCalled();
      expect(screen.queryByTestId('confirm-dialog-confirm')).toBeNull();
    });
  });

  it('enables coverage action when test case is selected', () => {
    render(
      <ProjectTree
        folders={mockFolders}
        testCases={mockTestCases}
        projectId={1}
        onRefresh={mockOnRefresh}
      />
    );

    const selectButtons = screen.getAllByRole('button', { name: 'Select' });
    fireEvent.click(selectButtons[1]);
    expect(screen.getByRole('button', { name: 'Coverage…' }).hasAttribute('disabled')).toBe(false);
  });
});
