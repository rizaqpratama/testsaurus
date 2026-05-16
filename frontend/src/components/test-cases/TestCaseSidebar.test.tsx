import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import TestCaseSidebar from './TestCaseSidebar';

const { mockList } = vi.hoisted(() => ({
  mockList: vi.fn(),
}));

const { mockGetTree } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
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
  foldersApi: { getTree: mockGetTree },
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

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({
    openModal: vi.fn(),
    foldersVersion: 1,
    testSuitesVersion: 1,
    userReady: true,
    selectedTestSuiteIds: { 1: 1 },
    setSelectedTestSuiteId: vi.fn(),
  })),
}));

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

describe('TestCaseSidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({ data: mockSuites });
    mockGetTree.mockResolvedValue({ data: mockFolders });
  });

  it('renders sidebar header', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Test Cases')).toBeTruthy();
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

  it('has new folder button', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      const newFolderButtons = screen.getAllByTitle('New folder');
      expect(newFolderButtons.length).toBeGreaterThan(0);
    });
  });

  it('has new test case button', async () => {
    render(<TestCaseSidebar projectId={1} />);
    await waitFor(() => {
      const newTestCaseButtons = screen.getAllByTitle('New test case');
      expect(newTestCaseButtons.length).toBeGreaterThan(0);
    });
  });
});
