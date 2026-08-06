import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import TestCasesPage from './page';
import type { Folder } from '@/types';

const { mockGetTree, mockGetCounts, mockSuiteList, mockProjectGet } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockGetCounts: vi.fn(),
  mockSuiteList: vi.fn(),
  mockProjectGet: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ projectId: '1' }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree, getTestCaseCounts: mockGetCounts },
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: { list: mockSuiteList },
}));

vi.mock('@/lib/api/projects', () => ({
  projectsApi: { get: mockProjectGet },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({ selectedTestSuiteIds: {} })),
}));

// The tree is exercised in ProjectTree.test.tsx; here it is only a placeholder.
vi.mock('@/components/test-cases/ProjectTree', () => ({
  default: vi.fn(() => <div data-testid="project-tree" />),
}));

vi.mock('@/components/ai/GenerateFromJiraModal', () => ({
  default: vi.fn(({ open, onClose }) =>
    open ? <div data-testid="generate-modal"><button onClick={onClose}>Close</button></div> : null,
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

describe('TestCasesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetTree.mockResolvedValue({ data: mockFolders });
    mockGetCounts.mockResolvedValue({ data: { 1: 3 } });
    mockSuiteList.mockResolvedValue({ data: [{ id: 1, name: 'Default', isDefault: true }] });
    mockProjectGet.mockResolvedValue({ data: { id: 1, name: 'Ninja Delivery' } });
  });

  afterEach(cleanup);

  it('titles the page with the project name and counts beneath it', async () => {
    render(<TestCasesPage />);

    await waitFor(() => expect(screen.getByText('Ninja Delivery')).toBeTruthy());
    expect(screen.getByText('3 test cases across 1 folder')).toBeTruthy();
  });

  it('falls back to a placeholder title when the project cannot be read', async () => {
    mockProjectGet.mockRejectedValue(new Error('403'));
    render(<TestCasesPage />);

    // The rest of the page must still render — the name is not load-bearing.
    await waitFor(() => expect(screen.getByTestId('project-tree')).toBeTruthy());
    expect(screen.getByText('Project')).toBeTruthy();
  });

  it('groups Generate with the other project-level actions', async () => {
    render(<TestCasesPage />);

    await waitFor(() => expect(screen.getByText('Generate')).toBeTruthy());
    expect(screen.getByText('Import from Cucumber Studio')).toBeTruthy();
    expect(screen.getByText('New Test Case')).toBeTruthy();
  });

  it('opens the generate modal from the header button', async () => {
    render(<TestCasesPage />);
    await waitFor(() => expect(screen.getByText('Generate')).toBeTruthy());

    fireEvent.click(screen.getByText('Generate'));

    expect(screen.getByTestId('generate-modal')).toBeTruthy();
  });

  it('reloads the tree when the generate modal closes', async () => {
    render(<TestCasesPage />);
    await waitFor(() => expect(mockGetTree).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('Generate'));
    fireEvent.click(screen.getByText('Close'));

    // Generated test cases must show up without a manual refresh.
    await waitFor(() => expect(mockGetTree).toHaveBeenCalledTimes(2));
  });
});
