import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestCaseForm from './TestCaseForm';

const { mockCreate, mockUpdate, mockGetSteps, mockListEmbedded } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockGetSteps: vi.fn(),
  mockListEmbedded: vi.fn(),
}));

const { mockListByProject, mockTagCreate } = vi.hoisted(() => ({
  mockListByProject: vi.fn(),
  mockTagCreate: vi.fn(),
}));

const { mockGetTree, mockFolderCreate } = vi.hoisted(() => ({
  mockGetTree: vi.fn(),
  mockFolderCreate: vi.fn(),
}));

const { mockListSuites } = vi.hoisted(() => ({
  mockListSuites: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockEditor = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
      <textarea
        data-testid="gherkin-editor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    );
    MockEditor.displayName = 'GherkinEditor';
    return MockEditor;
  },
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    create: mockCreate,
    update: mockUpdate,
    getSteps: mockGetSteps,
    listEmbedded: mockListEmbedded,
  },
}));

vi.mock('@/lib/api/tags', () => ({
  tagsApi: { listByProject: mockListByProject, create: mockTagCreate },
}));

vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getTree: mockGetTree, create: mockFolderCreate },
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: { list: mockListSuites },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(() => ({
    selectedTestSuiteIds: {},
  })),
}));

vi.mock('@/lib/gherkin', () => ({
  formatGherkin: vi.fn((content) => content),
}));

const mockTags = [
  { id: 1, name: 'smoke', color: '#1f8a65' },
];

const mockFolders = [
  { id: 1, name: 'Auth', projectId: 1, children: [] },
];

const mockSuites = [
  { id: 1, name: 'Default Suite', isDefault: true },
];

describe('TestCaseForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockListByProject.mockResolvedValue({ data: mockTags });
    mockGetTree.mockResolvedValue({ data: mockFolders });
    mockGetSteps.mockResolvedValue({ data: [] });
    mockListEmbedded.mockResolvedValue({ data: [] });
    mockListSuites.mockResolvedValue({ data: mockSuites });
    mockCreate.mockResolvedValue({ data: { id: 99 } });
  });

  afterEach(cleanup);

  it('renders form fields', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });
  });

  it('shows validation error when title is empty', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Describe the test case...')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create Test Case' }));

    await waitFor(() => {
      expect(screen.getByText('Title is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('shows cancel button', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    });
  });

  it('has format button for Gherkin content', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Format')).toBeTruthy();
    });
  });

  it('shows folder selector', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByPlaceholderText('Search folder...')).toBeTruthy();
    });
  });

  it('shows labels section', async () => {
    render(<TestCaseForm projectId={1} />);
    await waitFor(() => {
      expect(screen.getByText('Labels')).toBeTruthy();
    });
  });
});
