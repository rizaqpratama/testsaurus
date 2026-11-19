import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestCaseDetail from './TestCaseDetail';
import type { Folder, TestCase } from '@/types';
import { useHasScope } from '@/lib/useProjectScope';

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

const { mockOpenModal, mockCloseSplitView } = vi.hoisted(() => ({
  mockOpenModal: vi.fn(),
  mockCloseSplitView: vi.fn(),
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

vi.mock('./AddToTestRunDialog', () => ({
  default: ({ onOpenChange }: any) => <div data-testid="mock-add-to-run-dialog"><button onClick={() => onOpenChange(false)}>close</button></div>,
}));

vi.mock('@/lib/useProjectScope', () => ({ useHasScope: vi.fn(() => true) }));

vi.mock('@/store', () => ({
  useAppStore: vi.fn((selector?: any) => {
    const state = { openModal: mockOpenModal, closeSplitView: mockCloseSplitView };
    return typeof selector === 'function' ? selector(state) : state;
  }),
}));

const authFolder: Folder = {
  id: 1,
  name: 'Auth',
  background: '',
  projectId: 1,
  testSuiteId: 1,
  parentId: null,
  position: 0,
  parent: undefined,
  children: [],
  createdAt: '2024-01-15T10:00:00Z',
  updatedAt: '2024-01-15T10:00:00Z',
};

const mockTestCase: TestCase = {
  id: 1,
  title: 'User Login Test',
  status: 'active',
  priority: 'high',
  automationTestCoverage: 'auto',
  folderId: 1,
  folder: authFolder,
  tags: [{ id: 1, name: 'smoke', color: '#1f8a65', projectId: 1 }],
  content: `Feature: User Login

Scenario: Successful login
  Given I am on the login page
  When I enter valid credentials
  Then I should be logged in`,
  metadata: [],
  isEmbedded: false,
  sequence: 1,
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

  it('numbers expanded Scenario Outline rows from zero to match tcRefId suffixes', () => {
    const outlineTestCase = {
      ...mockTestCase,
      refId: 'TC-OUTLINE',
      content: `Feature: User Login

Scenario Outline: Login as <role>
  Given I log in as <role>
  Then I see the <page> page

  Examples:
    | role  | page      |
    | admin | dashboard |
    | user  | home      |`,
    };

    render(<TestCaseDetail testCase={outlineTestCase} projectId={1} />);

    expect(screen.getByText('#0')).toBeTruthy();
    expect(screen.getByText('#1')).toBeTruthy();
    expect(screen.queryByText('#2')).toBeNull();
  });

  describe('split view mode', () => {
    it('hides Edit and the flat actions behind a kebab menu', () => {
      render(<TestCaseDetail testCase={mockTestCase} projectId={1} inSplitView />);

      expect(screen.queryByText('Edit')).toBeNull();
      expect(screen.queryByText('Export .feature')).toBeNull();
      expect(screen.getByTitle('More actions')).toBeTruthy();
    });

    it('links Go to the full page and closes the panel on click', () => {
      render(<TestCaseDetail testCase={mockTestCase} projectId={1} inSplitView />);

      const goLink = screen.getByText('Go').closest('a');
      expect(goLink?.getAttribute('href')).toBe('/projects/1/test-cases/1');

      fireEvent.click(goLink!);
      expect(mockCloseSplitView).toHaveBeenCalled();
    });

    it('offers Export, Move and Duplicate from the kebab menu', () => {
      render(<TestCaseDetail testCase={mockTestCase} projectId={1} inSplitView />);

      fireEvent.click(screen.getByTitle('More actions'));
      expect(screen.getByText('Export .feature')).toBeTruthy();
      expect(screen.getByText('Duplicate')).toBeTruthy();

      fireEvent.click(screen.getByText('Move'));
      expect(mockOpenModal).toHaveBeenCalledWith('move-item', { itemType: 'test-case', itemId: 1, projectId: 1 });
      // The menu closes after choosing an action.
      expect(screen.queryByText('Export .feature')).toBeNull();
    });
  });

  describe('Add to test run', () => {
    afterEach(() => vi.mocked(useHasScope).mockReturnValue(true));

    it('opens the dialog from the toolbar button', () => {
      render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);

      fireEvent.click(screen.getByTestId('add-to-test-run-btn'));

      expect(screen.getByTestId('mock-add-to-run-dialog')).toBeTruthy();
    });

    it('opens the dialog from the kebab menu in split view', () => {
      render(<TestCaseDetail testCase={mockTestCase} projectId={1} inSplitView />);

      fireEvent.click(screen.getByTitle('More actions'));
      fireEvent.click(screen.getByTestId('add-to-test-run-menu-item'));

      expect(screen.getByTestId('mock-add-to-run-dialog')).toBeTruthy();
    });

    it('is hidden without the write scope and for embedded cases', () => {
      vi.mocked(useHasScope).mockReturnValue(false);
      const { unmount } = render(<TestCaseDetail testCase={mockTestCase} projectId={1} />);
      expect(screen.queryByTestId('add-to-test-run-btn')).toBeNull();
      unmount();

      vi.mocked(useHasScope).mockReturnValue(true);
      render(<TestCaseDetail testCase={{ ...mockTestCase, isEmbedded: true }} projectId={1} />);
      expect(screen.queryByTestId('add-to-test-run-btn')).toBeNull();
    });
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
