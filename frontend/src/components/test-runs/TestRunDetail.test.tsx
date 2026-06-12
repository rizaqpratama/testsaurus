import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestRunDetail from './TestRunDetail';

const { mockAddItems, mockUpdate, mockRemoveItem, mockSyncSnapshots, mockRunNewBambooBuild, mockRerunBambooBuild, mockListEmbedded, mockGetProjectMembers, mockPush } = vi.hoisted(() => ({
  mockAddItems: vi.fn(),
  mockUpdate: vi.fn(),
  mockRemoveItem: vi.fn(),
  mockSyncSnapshots: vi.fn(),
  mockRunNewBambooBuild: vi.fn(),
  mockRerunBambooBuild: vi.fn(),
  mockListEmbedded: vi.fn(),
  mockGetProjectMembers: vi.fn(),
  mockPush: vi.fn(),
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
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));

vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { listEmbedded: mockListEmbedded } }));
vi.mock('@/lib/api/users', () => ({ usersApi: { getProjectMembers: mockGetProjectMembers } }));

vi.mock('./AddTestCasesModal', () => ({
  default: ({ open, onAdd }: any) => open ? <button data-testid="mock-add-modal-confirm" onClick={() => onAdd([301])}>mock add</button> : null,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, onConfirm, onCancel, title, description }: any) => open ? <div><p>{title}</p><p>{description}</p><button onClick={onConfirm}>confirm</button><button onClick={onCancel}>cancel</button></div> : null,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockAddItems.mockResolvedValue({ data: [{ id: 2, executionStatus: 'not_executed', testCase: { folder: { name: 'Core' } } }] });
  mockUpdate.mockResolvedValue({ data: { status: 'completed', name: 'Run A' } });
  mockRemoveItem.mockResolvedValue({});
  mockSyncSnapshots.mockResolvedValue({ data: { id: 1, name: 'Run A', status: 'not_started', executionMode: 'manual', projectId: 7, items: [] } });
  mockRunNewBambooBuild.mockResolvedValue({ data: { id: 11, name: 'Run A #10', status: 'pending', executionMode: 'automated', projectId: 7, items: [] } });
  mockRerunBambooBuild.mockResolvedValue({ data: { id: 1, name: 'Run A #9', status: 'pending', executionMode: 'automated', projectId: 7, items: [], bambooBuild: { buildNumber: '9' } } });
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
    await waitFor(() => expect(mockAddItems).toHaveBeenCalledWith(1, [301]));
  });

  it('sync snapshots opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync All'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'all'));
  });

  it('sync not executed only opens confirm and executes', async () => {
    render(<TestRunDetail run={makeRun()} />);
    fireEvent.click(screen.getByText('Sync Not Executed Only'));
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockSyncSnapshots).toHaveBeenCalledWith(1, 'not_executed_only'));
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

  it('run new bamboo build confirms then routes to new run', async () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'bamboo' }, bambooBuild: { buildNumber: '99' } } as any;
    render(<TestRunDetail run={automated} />);
    fireEvent.click(screen.getByText('Run New Build'));
    expect(screen.getByText('Queue New Bamboo Build')).toBeTruthy();
    expect(screen.getByText('This will queue a new Bamboo build and create a new automated test run. Bamboo results will not sync back to this run automatically yet.')).toBeTruthy();
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRunNewBambooBuild).toHaveBeenCalledWith(1));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/projects/7/test-runs/11'));
  });

  it('rerun bamboo build confirms then refreshes current run', async () => {
    const automated = { ...makeRun(), executionMode: 'automated', scopeFilter: { integrationProvider: 'bamboo' }, bambooBuild: { buildNumber: '99' } } as any;
    render(<TestRunDetail run={automated} />);
    fireEvent.click(screen.getByText('Re Run Build'));
    expect(screen.getByText('Queue Bamboo Rerun')).toBeTruthy();
    expect(screen.getByText('This will queue Bamboo again for the current test run. Bamboo results will not sync back to this run automatically yet.')).toBeTruthy();
    fireEvent.click(await screen.findByText('confirm'));
    await waitFor(() => expect(mockRerunBambooBuild).toHaveBeenCalledWith(1));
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
