import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import AddTestCasesModal from './AddTestCasesModal';

const { mockFoldersTree, mockGetTestCaseCounts, mockListAllByProject, mockSuitesList } = vi.hoisted(() => ({
  mockFoldersTree: vi.fn(),
  mockGetTestCaseCounts: vi.fn(),
  mockListAllByProject: vi.fn(),
  mockSuitesList: vi.fn(),
}));

vi.mock('@/lib/api/folders', () => ({ foldersApi: { getTree: mockFoldersTree, getTestCaseCounts: mockGetTestCaseCounts } }));
vi.mock('@/lib/api/test-cases', () => ({ listAllByProject: mockListAllByProject }));
vi.mock('@/lib/api/test-suites', () => ({ testSuitesApi: { list: mockSuitesList } }));

vi.mock('@/components/test-cases/TestCaseSelectionExplorer', () => ({
  default: ({ onChange, onLoadedCasesChange }: any) => (
    <>
      <button
        data-testid="selector-pick"
        onClick={() => {
          onLoadedCasesChange?.([{ id: 11, folderId: 1 }, { id: 22, folderId: 2 }]);
          onChange([11, 22]);
        }}
      >
        pick
      </button>
      <button
        data-testid="selector-pick-folder-2"
        onClick={() => {
          onLoadedCasesChange?.([{ id: 11, folderId: 1 }, { id: 22, folderId: 2 }]);
          onChange([22]);
        }}
      >
        pick folder 2
      </button>
    </>
  ),
}));

vi.mock('@/components/ui/Dialog', () => ({
  Dialog: ({ open, children }: any) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: any) => <div>{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2>{children}</h2>,
  DialogFooter: ({ children, ...props }: any) => <div {...props}>{children}</div>,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mockSuitesList.mockResolvedValue({ data: [{ id: 9, name: 'Suite X' }] });
  mockListAllByProject.mockResolvedValue({
    data: [{ id: 11, folderId: 1 }, { id: 22, folderId: 2 }],
    total: 2,
    complete: true,
  });
  mockFoldersTree.mockResolvedValue({ data: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] });
  mockGetTestCaseCounts.mockResolvedValue({ data: { 1: 1, 2: 1 } });
});

afterEach(cleanup);

const run = {
  id: 77,
  projectId: 3,
  testSuiteId: null,
  items: [{ testCaseId: 500 }],
} as any;

describe('AddTestCasesModal', () => {
  it('loads suite and folder metadata without eagerly loading all test cases', async () => {
    render(<AddTestCasesModal open onClose={vi.fn()} run={run} onAdd={vi.fn()} />);
    await waitFor(() => expect(mockGetTestCaseCounts).toHaveBeenCalledWith(3));
    expect(mockSuitesList).toHaveBeenCalledWith(3);
    expect(mockListAllByProject).not.toHaveBeenCalled();
  });

  it('confirm is disabled initially', async () => {
    render(<AddTestCasesModal open onClose={vi.fn()} run={run} onAdd={vi.fn()} />);
    const btn = await screen.findByTestId('add-test-cases-confirm');
    expect((btn as HTMLButtonElement).disabled).toBe(true);
  });

  it('calls onAdd and onClose on confirm', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(<AddTestCasesModal open onClose={onClose} run={run} onAdd={onAdd} />);

    fireEvent.click(await screen.findByTestId('selector-pick'));
    fireEvent.click(screen.getByTestId('add-test-cases-confirm'));

    await waitFor(() => expect(onAdd).toHaveBeenCalledWith([11, 22]));
    expect(onClose).toHaveBeenCalled();
  });

  it('cancel button closes modal', async () => {
    const onClose = vi.fn();
    render(<AddTestCasesModal open onClose={onClose} run={run} onAdd={vi.fn()} />);
    fireEvent.click(await screen.findByTestId('add-test-cases-cancel'));
    expect(onClose).toHaveBeenCalled();
  });

  it('uses the neutral modal action footer', async () => {
    render(<AddTestCasesModal open onClose={vi.fn()} run={run} onAdd={vi.fn()} />);
    const footer = await screen.findByTestId('add-test-cases-footer');
    expect(footer.className).toContain('bg-[var(--canvas-soft)]');
    expect(footer.className).toContain('border-[var(--hairline)]');
  });

  describe('automated runs', () => {
    const automatedRun = { id: 78, projectId: 3, testSuiteId: 9, executionMode: 'automated', items: [{ testCaseId: 500 }] } as any;
    const configuration = {
      testRunId: 78,
      version: 4,
      testCaseIds: [1, 2, 3],
      testCaseFolderIds: { 1: 1, 2: 2, 3: 2 },
      executionLayout: {
        planKey: 'plan',
        planEnv: [],
        jobs: [
          { id: 'job-a', name: 'API', phase: 'P2', env: [], assignments: [{ testCaseId: 1 }] },
          { id: 'job-b', name: 'Web', phase: 'P2', env: [], assignments: [{ testCaseId: 2 }, { testCaseId: 3 }] },
        ],
      },
    } as any;

    it('shows the target job only for automated runs', async () => {
      const { unmount } = render(<AddTestCasesModal open onClose={vi.fn()} run={run} onAdd={vi.fn()} />);
      await screen.findByTestId('selector-pick');
      expect(screen.queryByTestId('add-test-cases-job')).toBeNull();
      unmount();

      render(<AddTestCasesModal open onClose={vi.fn()} run={automatedRun} onAdd={vi.fn()} automation={{ configuration }} />);
      expect(await screen.findByTestId('add-test-cases-job')).toBeTruthy();
      expect(screen.getByTestId('add-test-cases-next-build-note').textContent)
        .toBe('Added cases run in the next build. Builds already in progress are not changed.');
    });

    it('defaults to the job holding the most cases from the selected folders and submits it', async () => {
      const onAdd = vi.fn().mockResolvedValue(undefined);
      render(<AddTestCasesModal open onClose={vi.fn()} run={automatedRun} onAdd={onAdd} automation={{ configuration }} />);

      fireEvent.click(await screen.findByTestId('selector-pick-folder-2'));
      await waitFor(() => expect((screen.getByTestId('add-test-cases-job') as HTMLSelectElement).value).toBe('job-b'));
      fireEvent.click(screen.getByTestId('add-test-cases-confirm'));

      await waitFor(() => expect(onAdd).toHaveBeenCalledWith([22], 'job-b'));
    });

    it('keeps a manually picked job when the selection changes', async () => {
      const onAdd = vi.fn().mockResolvedValue(undefined);
      render(<AddTestCasesModal open onClose={vi.fn()} run={automatedRun} onAdd={onAdd} automation={{ configuration }} />);

      fireEvent.change(await screen.findByTestId('add-test-cases-job'), { target: { value: 'job-a' } });
      fireEvent.click(screen.getByTestId('selector-pick-folder-2'));
      await waitFor(() => expect((screen.getByTestId('add-test-cases-confirm') as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByTestId('add-test-cases-confirm'));

      await waitFor(() => expect(onAdd).toHaveBeenCalledWith([22], 'job-a'));
    });

    it('passes no job for manual runs', async () => {
      const onAdd = vi.fn().mockResolvedValue(undefined);
      render(<AddTestCasesModal open onClose={vi.fn()} run={run} onAdd={onAdd} />);

      fireEvent.click(await screen.findByTestId('selector-pick'));
      await waitFor(() => expect((screen.getByTestId('add-test-cases-confirm') as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(screen.getByTestId('add-test-cases-confirm'));

      await waitFor(() => expect(onAdd).toHaveBeenCalledWith([11, 22]));
    });
  });
});
