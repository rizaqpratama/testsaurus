import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestCaseDetail from './TestCaseDetail';

const { mockGetSimilar, mockListEmbedded } = vi.hoisted(() => ({
  mockGetSimilar: vi.fn(),
  mockListEmbedded: vi.fn(),
}));

const { mockListForEntity, mockGetEntityActors } = vi.hoisted(() => ({
  mockListForEntity: vi.fn(),
  mockGetEntityActors: vi.fn(),
}));

const { mockListByTestCase } = vi.hoisted(() => ({
  mockListByTestCase: vi.fn(),
}));

const { mockOpenModal } = vi.hoisted(() => ({
  mockOpenModal: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: {
    getSimilar: mockGetSimilar,
    listEmbedded: mockListEmbedded,
  },
}));

vi.mock('@/lib/api/audit-logs', () => ({
  auditLogsApi: {
    listForEntity: mockListForEntity,
    getEntityActors: mockGetEntityActors,
  },
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    listByTestCase: mockListByTestCase,
  },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector?: any) => {
    const state = { openModal: mockOpenModal };
    return typeof selector === 'function' ? selector(state) : state;
  }),
}));

const mockTestCase = {
  id: 1,
  title: 'User Login Test',
  status: 'active' as const,
  priority: 'high' as const,
  automationTestCoverage: 'auto' as const,
  folderId: 1,
  folder: {
    id: 1,
    name: 'Auth',
    background: '',
    parent: null,
  },
  tags: [{ id: 1, name: 'smoke', color: '#1f8a65' }],
  content: `Feature: User Login

Scenario: Successful login
  Given I am on the login page
  When I enter valid credentials
  Then I should be logged in`,
  metadata: [],
  isEmbedded: false,
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-15T10:00:00Z',
  projectId: 1,
  refId: 'TC-001',
};

describe('TestCaseDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSimilar.mockResolvedValue({ data: [] });
    mockListByTestCase.mockResolvedValue({ data: [] });
    mockListForEntity.mockResolvedValue({ data: [] });
    mockGetEntityActors.mockResolvedValue({ data: null });
    mockListEmbedded.mockResolvedValue({ data: [] });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders test case title', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getByText('User Login Test')).toBeTruthy();
  });

  it('renders reference ID', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('TC-001')[0]).toBeTruthy();
  });

  it('renders tags', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('smoke')[0]).toBeTruthy();
  });

  it('renders folder name', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('in Auth')[0]).toBeTruthy();
  });

  it('renders steps section', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('Steps')[0]).toBeTruthy();
  });

  it('renders export button', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('Export .feature')[0]).toBeTruthy();
  });

  it('renders edit button', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('Edit')[0]).toBeTruthy();
  });

  it('renders move button', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText('Move')[0]).toBeTruthy();
  });

  it('shows embedded badge for embedded test cases', () => {
    const embeddedTestCase = { ...mockTestCase, isEmbedded: true };
    render(<TestCaseDetail testCase={embeddedTestCase} projectId={1} />);
    expect(screen.getByText('Reusable')).toBeTruthy();
  });

  it('shows empty steps message when no content', () => {
    const emptyTestCase = { ...mockTestCase, content: '' };
    render(<TestCaseDetail testCase={emptyTestCase} projectId={1} />);
    expect(screen.getByText('No steps yet — click Edit to add Gherkin steps')).toBeTruthy();
  });

  it('renders created and updated timestamps', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    expect(screen.getAllByText(/Created:/)[0]).toBeTruthy();
    expect(screen.getAllByText(/Updated:/)[0]).toBeTruthy();
  });

  it('opens move modal from Move action', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    fireEvent.click(screen.getAllByText('Move')[0]);
    expect(mockOpenModal).toHaveBeenCalledWith('move-item', { itemType: 'test-case', itemId: 1, projectId: 1 });
  });

  it('renders edit link to test-case edit page', () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    const editLink = screen.getAllByRole('link').find((link) => link.getAttribute('href')?.includes('/projects/1/test-cases/1/edit'));
    expect(editLink).toBeTruthy();
  });

  it('loads similar panel content when expanded', async () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    fireEvent.click(screen.getByRole('button', { name: /Similar Test Cases/i }));

    await waitFor(() => {
      expect(mockGetSimilar).toHaveBeenCalledWith(1, 5);
    });
    expect(await screen.findByText('No similar test cases found.')).toBeTruthy();
  });

  it('loads change history panel and shows empty state', async () => {
    render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
    fireEvent.click(screen.getByRole('button', { name: /Change History/i }));

    await waitFor(() => {
      expect(mockListForEntity).toHaveBeenCalledWith(1, 'TestCase', 1, 5);
    });
    expect(await screen.findByText('No history found.')).toBeTruthy();
  });
});
