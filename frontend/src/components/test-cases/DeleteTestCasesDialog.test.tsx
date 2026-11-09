import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import DeleteTestCasesDialog from './DeleteTestCasesDialog';
import { ApiError } from '@/lib/api/client';
import { useToastStore } from '@/store/toasts';

const { mockGetImpact, mockTrash, mockRestore, mockFolderImpact, mockFolderDelete } = vi.hoisted(() => ({
  mockGetImpact: vi.fn(),
  mockTrash: vi.fn(),
  mockRestore: vi.fn(),
  mockFolderImpact: vi.fn(),
  mockFolderDelete: vi.fn(),
}));

vi.mock('@/lib/api/test-cases', () => ({
  testCasesApi: { getDeleteImpact: mockGetImpact, trash: mockTrash, restore: mockRestore },
}));
vi.mock('@/lib/api/folders', () => ({
  foldersApi: { getDeleteImpact: mockFolderImpact, delete: mockFolderDelete },
}));
vi.mock('next/link', () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));

const none = { data: { selectedCount: 1, referenced: [], confirmationRequired: null, confirmationKind: null } };
const referenced = (overrides: Record<string, unknown> = {}) => ({
  data: {
    selectedCount: 1,
    referenced: [{
      id: 7, refId: 'TC-42', title: 'Login works',
      runs: [{ id: 1, name: 'Nightly', status: 'completed', executionMode: 'automated', inFutureScope: true }],
      usedByCases: [],
    }],
    confirmationRequired: 'TC-42',
    confirmationKind: 'ref-id',
    ...overrides,
  },
});

const confirmButton = () => screen.getByTestId('confirm-dialog-confirm') as HTMLButtonElement;

function renderDialog(target: any = { kind: 'cases', ids: [7] }) {
  const onDeleted = vi.fn();
  const onClose = vi.fn();
  render(<DeleteTestCasesDialog projectId={3} target={target} onClose={onClose} onDeleted={onDeleted} />);
  return { onDeleted, onClose };
}

describe('DeleteTestCasesDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useToastStore.setState({ toasts: [] });
    mockTrash.mockResolvedValue({ data: { trashBatchId: 'batch-9', count: 1 } });
    mockRestore.mockResolvedValue({ data: { restored: [], pendingScope: [{ id: 1 }, { id: 2 }] } });
  });
  afterEach(() => cleanup());

  it('needs only a plain confirm when no test run uses the case, then offers Undo', async () => {
    mockGetImpact.mockResolvedValue(none);
    const { onDeleted } = renderDialog();

    await waitFor(() => expect(confirmButton().disabled).toBe(false));
    expect(screen.queryByTestId('delete-confirm-input')).toBeNull();
    fireEvent.click(confirmButton());

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith({ count: 1 }));
    expect(mockTrash).toHaveBeenCalledWith(3, [7], undefined, undefined);

    const toast = useToastStore.getState().toasts[0];
    expect(toast.actionLabel).toBe('Undo');
    await toast.onAction!();
    expect(mockRestore).toHaveBeenCalledWith(3, { batchId: 'batch-9' });
    // Undo does not re-add the cases to upcoming builds; it says where to review that.
    expect(useToastStore.getState().toasts.some((t) => /2 upcoming-build assignments were removed/.test(t.message))).toBe(true);
  });

  it('keeps Delete disabled until the refId is typed, ignoring case and spacing', async () => {
    mockGetImpact.mockResolvedValue(referenced());
    renderDialog();

    const input = await screen.findByTestId('delete-confirm-input');
    expect(screen.getByTestId('delete-impact-list').textContent).toContain('Nightly (next build)');
    expect(confirmButton().disabled).toBe(true);

    fireEvent.change(input, { target: { value: 'TC-4' } });
    expect(confirmButton().disabled).toBe(true);

    fireEvent.change(input, { target: { value: '  tc-42 ' } });
    expect(confirmButton().disabled).toBe(false);
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockTrash).toHaveBeenCalledWith(3, [7], 'tc-42', undefined));
  });

  it('asks for the number of affected cases on a bulk delete', async () => {
    mockGetImpact.mockResolvedValue(referenced({ selectedCount: 5, confirmationRequired: '1', confirmationKind: 'count' }));
    renderDialog({ kind: 'cases', ids: [1, 2, 3, 4, 7] });

    const input = await screen.findByTestId('delete-confirm-input');
    fireEvent.change(input, { target: { value: 'TC-42' } });
    expect(confirmButton().disabled).toBe(true);
    fireEvent.change(input, { target: { value: '1' } });
    expect(confirmButton().disabled).toBe(false);
  });

  it('refreshes the impact when the server says the case became used after the dialog opened', async () => {
    mockGetImpact.mockResolvedValueOnce(none).mockResolvedValueOnce(referenced());
    mockTrash.mockRejectedValueOnce(new ApiError(409, 'confirmation required'));
    const { onDeleted } = renderDialog();

    await waitFor(() => expect(confirmButton().disabled).toBe(false));
    fireEvent.click(confirmButton());

    expect(await screen.findByTestId('delete-confirm-input')).toBeTruthy();
    expect(screen.getByText(/now used by a test run/i)).toBeTruthy();
    expect(confirmButton().disabled).toBe(true);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it('warns that runs lose an embedded scenario\'s steps if it is permanently deleted', async () => {
    mockGetImpact.mockResolvedValue(referenced({
      referenced: [{
        id: 7, refId: 'TC-9', title: 'Login as admin', runs: [],
        usedByCases: [{ id: 3, refId: 'TC-3', title: 'Uses it' }],
      }],
      confirmationRequired: 'TC-9',
    }));
    renderDialog();

    expect(await screen.findByText(/will not show its steps if it is permanently deleted/i)).toBeTruthy();
  });

  it('deletes a folder with the typed confirmation and tells the user where the cases went', async () => {
    mockFolderImpact.mockResolvedValue(referenced({ selectedCount: 12, confirmationRequired: '1', confirmationKind: 'count' }));
    mockFolderDelete.mockResolvedValue(undefined);
    const { onDeleted } = renderDialog({ kind: 'folder', folderId: 11, folderName: 'Checkout' });

    fireEvent.change(await screen.findByTestId('delete-confirm-input'), { target: { value: '1' } });
    fireEvent.click(confirmButton());

    await waitFor(() => expect(mockFolderDelete).toHaveBeenCalledWith(3, 11, '1'));
    expect(onDeleted).toHaveBeenCalled();
    expect(useToastStore.getState().toasts[0].message).toContain('12 test cases moved to Trash');
  });
});
