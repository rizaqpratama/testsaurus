import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestRunDetail from './TestRunDetail';

const { mockAddItems, mockUpdate, mockRemoveItem, mockSyncSnapshots, mockRunNewBambooBuild, mockRerunBambooBuild, mockListEmbedded, mockGetProjectMembers, mockPush, mockGet, mockListExecutions, mockGetExecution, mockStartExecution, navState } = vi.hoisted(() => ({
  mockAddItems: vi.fn(),
  mockUpdate: vi.fn(),
  mockRemoveItem: vi.fn(),
  mockSyncSnapshots: vi.fn(),
  mockRunNewBambooBuild: vi.fn(),
  mockRerunBambooBuild: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockGetProjectMembers: vi.fn(),
  mockPush: vi.fn(),
  mockGet: vi.fn(),
  mockListExecutions: vi.fn(),
  mockGetExecution: vi.fn(),
  mockStartExecution: vi.fn(),
  navState: { search: '' },
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    addItems: mockAddItems,
    update: mockUpdate,
    removeItem: mockRemoveItem,
    syncSnapshots: mockSyncSnapshots,
    runNewBambooBuild: mockRunNewBambooBuild,
    rerunBambooBuild: mockRerunBambooBuild,
    dispatchGithub: vi.fn(),
    get: mockGet,
    listExecutions: mockListExecutions,
    getExecution: mockGetExecution,
    startExecution: mockStartExecution,
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => '/projects/7/test-runs/1',
  useSearchParams: () => new URLSearchParams(navState.search),
}));

vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { listEmbedded: mockListEmbedded } }));
vi.mock('@/lib/api/users', () => ({ usersApi: { getProjectMembers: mockGetProjectMembers } }));

vi.mock('./AddTestCasesModal', () => ({
  default: ({ open, onAdd }: any) => open ? <button data-testid="mock-add-modal-confirm" onClick={() => onAdd([301])}>mock add</button> : null,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, onConfirm, onCancel, title, description }: any) => open ? <div><p>{title}</p><p>{description}</p><button onClick={onConfirm}>confirm</button><button onClick={onCancel}>cancel</button></div> : null,
}));

const emptyExecutionsPage = { data: [], meta: { page: 1, limit: 5, total: 1, pages: 1, timestamp: '' } };

function makeExecution(overrides: Record<string, unknown> = {}) {
  return {
    id: 100,
    testRunId: 1,
    executionIndex: 1,
    status: 'not_started',
    trigger: 'manual',
    bambooBuild: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  navState.search = '';
  mockAddItems.mockResolvedValue({ data: [{ id: 2, executionStatus: 'not_executed', testCase: { folder: { name: 'Core' } } }] });
  mockUpdate.mockResolvedValue({ data: { status: 'completed', name: 'Run A' } });
  mockRemoveItem.mockResolvedValue({});
  mockSyncSnapshots.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 100, currentExecution: makeExecution() } });
  mockRunNewBambooBuild.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'pending', executionMode: 'automated', projectId: 7, items: [], currentExecutionId: 101, currentExecution: makeExecution({ id: 101, executionIndex: 2, status: 'pending', trigger: 'bamboo' }) } });
  mockRerunBambooBuild.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'pending', executionMode: 'automated', projectId: 7, items: [], currentExecutionId: 100, currentExecution: makeExecution({ status: 'pending' }), bambooBuild: { buildNumber: '9' } } });
  mockStartExecution.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 101, currentExecution: makeExecution({ id: 101, executionIndex: 2 }) } });
  mockGet.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [], currentExecutionId: 100, currentExecution: makeExecution() } });
  mockListExecutions.mockResolvedValue(emptyExecutionsPage);
  mockGetExecution.mockResolvedValue({ data: makeExecution() });
  mockListEmbedded.mockResolvedValue({ data: [] });
  mockGetProjectMembers.mockResolvedValue({ data: [] });
});

afterEach(cleanup);

function makeRun() {
  return {
    id: 1,
    name: 'Run A',
    status: 'not_started',
    executionMode: 'manual',
    projectId: 7,
    currentExecutionId: 100,
    currentExecution: makeExecution(),
    items: [
      {
        id: 10,
        executionStatus: 'not_executed',
        artifacts: [],
        stepStatuses: null,
        notes: null,
        assignedTo: null,
        testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Login', refId: 'TC-1', content: 'Given user logs in' },
      },
    ],
  } as any;
}

describe('TestRunDetail', () => {
  it('renders summary and grouped folder heading', () => {
    render(<TestRunDetail run={makeRun()} />);
    expect(screen.getByText('Run A')).toBeTruthy();
    expect(screen.getByText('Core')).toBeTruthy();
    expect(screen.getAllByText((_, el) => (el?.textContent ?? '').includes('/1 executed')).length).toBeGreaterThan(0);
  });

  it('opens add modal and adds items', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTestId('add-test-cases-btn'));
    fireEvent.click(await screen.findByTestId('mock-add-modal-confirm'));
    await waitFor(() => expect(mockAddItems).toHaveBeenCalledWith(1, [301], 100));
  });

  it('sync snapshots opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync All'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'all', 100));
  });

  it('sync not executed only opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync Not Executed Only'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'not_executed_only', 100));
  });

  it('shows automated integration info', () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'github' } } as any;
    render(<TestRunDetail run={automated} />);
    expect(screen.getByText('Integration: GitHub')).toBeTruthy();
  });

  it('shows bamboo integration branch label', () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'bamboo' }, bambooBuild: { buildNumber: '99', buildUrl: 'https://bamboo.local/browse/APP-99' } } as any;
    render(<TestRunDetail run={automated} />);
    expect(screen.getByText('Integration: Bamboo')).toBeTruthy();
    expect(screen.getByText('Run New Build')).toBeTruthy();
    expect(screen.getByText('Re Run Build')).toBeTruthy();
    expect(screen.getByText('Bamboo #99')).toBeTruthy();
  });

  it('run new bamboo build stays on the same run as a new execution', async () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'bamboo' }, bambooBuild: { buildNumber: '99' } } as any;
    render(<TestRunDetail run={automated} />);
    fireEvent.click(screen.getByText('Run New Build'));
    expect(screen.getByText('Queue New Bamboo Build')).toBeTruthy();
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRunNewBambooBuild).toHaveBeenCalledWith(1));
    // No navigation to a cloned run — the new build is Execution #2 of this run.
    expect(mockPush).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Execution #2'));
  });

  it('rerun bamboo build passes the selected execution id', async () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'bamboo' }, bambooBuild: { buildNumber: '99' } } as any;
    render(<TestRunDetail run={automated} />);
    fireEvent.click(screen.getByText('Re Run Build'));
    expect(screen.getByText('Queue Bamboo Rerun')).toBeTruthy();
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRerunBambooBuild).toHaveBeenCalledWith(1, 100));
  });

  it('start new execution keeps history and swaps to the new build', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTestId('start-execution-btn'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockStartExecution).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Execution #2'));
  });

  it('loads a historical build from the ?build= param and marks it as history', async () => {
    navState.search = 'build=1';
    const run = { ...makeRun(), currentExecutionId: 101, currentExecution: makeExecution({ id: 101, executionIndex: 2 }) } as any;
    mockListExecutions.mockResolvedValue({ data: [makeExecution({ id: 100, executionIndex: 1, status: 'failed' })], meta: { page: 1, limit: 5, total: 2, pages: 1, timestamp: '' } });
    mockGetExecution.mockResolvedValue({
      data: makeExecution({
        id: 100,
        executionIndex: 1,
        status: 'failed',
        items: [{
          id: 8,
          executionStatus: 'failed',
          artifacts: [],
          stepStatuses: null,
          notes: null,
          assignedTo: null,
          snapshotTitle: 'Old login scenario',
          testCase: { folder: { name: 'Core' }, folderId: 1, title: 'Login', refId: 'TC-1', content: 'Given user logs in' },
        }],
      }),
    });

    render(<TestRunDetail run={run} />);

    await waitFor(() => expect(mockGetExecution).toHaveBeenCalledWith(1, 100));
    await waitFor(() => expect(screen.getByTestId('execution-badge').textContent).toContain('Execution #1 (history)'));
    expect(screen.getByText('Old login scenario')).toBeTruthy();
  });

  it('removes test case item after confirmation', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Remove from run'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRemoveItem).toHaveBeenCalledWith(10));
  });

  it('does not remove item when delete confirmation is cancelled', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByTitle('Remove from run'));
    fireEvent.click(await screen.findByText('cancel'));
    expect(mockRemoveItem).not.toHaveBeenCalled();
  });

  it('does not sync snapshots when confirmation is cancelled', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync All'));
    fireEvent.click(await screen.findByText('cancel'));
    expect(mockSyncSnapshots).not.toHaveBeenCalled();
  });
});
