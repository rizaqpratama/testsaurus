import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AddToTestRunDialog from './AddToTestRunDialog';

const { mockCandidates, mockAddItems, mockAddAssignments, mockGetConfiguration, mockPush, mockToastPush } = vi.hoisted(() => ({
  mockCandidates: vi.fn(),
  mockAddItems: vi.fn(),
  mockAddAssignments: vi.fn(),
  mockGetConfiguration: vi.fn(),
  mockPush: vi.fn(),
  mockToastPush: vi.fn(),
}));

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    listCandidatesForTestCase: mockCandidates,
    addItems: mockAddItems,
    addAutomationAssignments: mockAddAssignments,
    getAutomationConfiguration: mockGetConfiguration,
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
vi.mock('@/store/toasts', () => ({
  useToastStore: (selector: any) => selector({ push: mockToastPush }),
}));
vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div>{children}</div>,
}));

const testCase = { id: 5, folderId: 20, refId: 'TC-5', title: 'Login' };
const manualRun = { id: 1, name: 'Manual smoke', executionMode: 'manual', status: 'in_progress', updatedAt: '2026-01-01' };
const autoRun = { id: 2, name: 'Nightly', executionMode: 'automated', status: 'failed', updatedAt: '2026-01-02' };
const configuration = {
  version: 7,
  testCaseIds: [1, 2],
  testCaseFolderIds: { 1: 10, 2: 20 },
  executionLayout: {
    planKey: 'p',
    planEnv: [],
    jobs: [
      { id: 'job-a', name: 'API', phase: 'P2', env: [], assignments: [{ testCaseId: 1 }] },
      { id: 'job-b', name: 'Web', phase: 'P2', env: [], assignments: [{ testCaseId: 2 }] },
    ],
  },
};

const renderDialog = (onAdded = vi.fn(), onOpenChange = vi.fn()) => {
  render(<AddToTestRunDialog open onOpenChange={onOpenChange} testCase={testCase as any} projectId={9} onAdded={onAdded} />);
  return { onAdded, onOpenChange };
};

beforeEach(() => {
  vi.clearAllMocks();
  mockCandidates.mockResolvedValue({ data: [manualRun, autoRun] });
  mockAddItems.mockResolvedValue({ data: [] });
  mockAddAssignments.mockResolvedValue({ data: configuration });
  mockGetConfiguration.mockResolvedValue({ data: configuration });
});

afterEach(cleanup);

describe('AddToTestRunDialog', () => {
  it('lists candidate runs with mode and status', async () => {
    renderDialog();

    expect(await screen.findByText('Manual smoke')).toBeTruthy();
    expect(screen.getByText('Nightly')).toBeTruthy();
    expect(screen.getByText('Manual')).toBeTruthy();
    expect(screen.getByText('Automated')).toBeTruthy();
    expect(mockCandidates).toHaveBeenCalledWith(5);
  });

  it('shows an empty state when no run can take the case', async () => {
    mockCandidates.mockResolvedValue({ data: [] });
    renderDialog();

    expect((await screen.findByTestId('add-to-test-run-empty')).textContent)
      .toBe('No active runs in this suite can take this case.');
  });

  it('adds to a manual run without asking for a job', async () => {
    const { onAdded, onOpenChange } = renderDialog();

    fireEvent.click(await screen.findByTestId('add-to-test-run-option-1'));
    expect(screen.queryByTestId('add-to-test-run-job')).toBeNull();
    fireEvent.click(screen.getByTestId('add-to-test-run-confirm'));

    await waitFor(() => expect(mockAddItems).toHaveBeenCalledWith(1, [5]));
    expect(mockAddAssignments).not.toHaveBeenCalled();
    expect(onAdded).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mockToastPush).toHaveBeenCalledWith(expect.objectContaining({ message: 'Added to Manual smoke.', actionLabel: 'View run' }));
    mockToastPush.mock.calls[0][0].onAction();
    expect(mockPush).toHaveBeenCalledWith('/projects/9/test-runs/1');
  });

  it('asks for a job on an automated run, defaulting to the one with the same folder, and sends no version', async () => {
    renderDialog();

    fireEvent.click(await screen.findByTestId('add-to-test-run-option-2'));
    const select = (await screen.findByTestId('add-to-test-run-job')) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe('job-b'));
    fireEvent.click(screen.getByTestId('add-to-test-run-confirm'));

    await waitFor(() => expect(mockAddAssignments).toHaveBeenCalledWith(2, { jobId: 'job-b', refs: [{ testCaseId: 5 }] }));
    expect(mockAddItems).not.toHaveBeenCalled();
  });

  it('allows a single run selection at a time and requires one before confirming', async () => {
    renderDialog();

    const confirm = (await screen.findByTestId('add-to-test-run-confirm')) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('add-to-test-run-option-1'));
    fireEvent.click(screen.getByTestId('add-to-test-run-option-2'));

    expect((screen.getByTestId('add-to-test-run-option-1') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByTestId('add-to-test-run-option-2') as HTMLInputElement).checked).toBe(true);
  });

  it('shows the error and stays open when adding fails', async () => {
    mockAddItems.mockRejectedValue(new Error('boom'));
    const { onOpenChange } = renderDialog();

    fireEvent.click(await screen.findByTestId('add-to-test-run-option-1'));
    fireEvent.click(screen.getByTestId('add-to-test-run-confirm'));

    expect((await screen.findByRole('alert')).textContent).toBe('boom');
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
