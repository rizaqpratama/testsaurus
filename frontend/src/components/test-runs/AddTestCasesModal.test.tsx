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
  default: ({ onChange }: any) => <button data-testid="selector-pick" onClick={() => onChange([11, 22])}>pick</button>,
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
});
