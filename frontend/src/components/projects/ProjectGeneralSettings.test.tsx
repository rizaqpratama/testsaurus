import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProjectGeneralSettings from './ProjectGeneralSettings';

const { mockSync, mockScope } = vi.hoisted(() => ({ mockSync: vi.fn(), mockScope: vi.fn(() => true) }));
vi.mock('@/lib/api/test-cases', () => ({ testCasesApi: { syncRefIds: mockSync } }));
vi.mock('@/lib/useProjectScope', () => ({ useHasScope: mockScope }));

const {
  mockGet,
  mockUpdate,
  mockDelete,
  mockPush,
  mockRefresh,
  mockRefreshProjects,
  mockSetActiveProject,
} = vi.hoisted(() => ({
  mockGet: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockPush: vi.fn(),
  mockRefresh: vi.fn(),
  mockRefreshProjects: vi.fn(),
  mockSetActiveProject: vi.fn(),
}));

vi.mock('@/lib/api/projects', () => ({
  projectsApi: {
    get: mockGet,
    update: mockUpdate,
    delete: mockDelete,
  },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock('@/store', () => ({
  useAppStore: () => ({
    refreshProjects: mockRefreshProjects,
    setActiveProject: mockSetActiveProject,
  }),
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, onConfirm, onCancel, confirmLabel = 'Delete Project' }: any) =>
    open ? (
      <div>
        <p>{title}</p>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm}>{confirmLabel}</button>
      </div>
    ) : null,
}));

describe('ProjectGeneralSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockScope.mockReturnValue(true);
    mockUpdate.mockResolvedValue({ data: {} });
    mockSync.mockResolvedValue({ data: { updated: 2, alreadySynced: 0, conflicts: [] } });
    mockGet.mockResolvedValue({
      data: {
        id: 9,
        name: 'Checkout',
        description: 'Payment flows',
        tcPrefix: 'CHK',
      },
    });
  });

  afterEach(cleanup);

  async function requestPrefixChange(value = 'NEW') {
    render(<ProjectGeneralSettings projectId={9} />);
    await screen.findByDisplayValue('CHK');
    fireEvent.change(screen.getByLabelText('TC Ref Prefix'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Save General Settings' }));
  }

  it('explains automation impact and cancels without saving or synchronizing', async () => {
    await requestPrefixChange();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/Your automation code will not be updated/)).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByDisplayValue('NEW')).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockSync).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Existing test case references' })).toBeNull();
  });

  it('saves before synchronizing and reports partial success with conflict links', async () => {
    let finishSave!: (value: unknown) => void;
    mockUpdate.mockReturnValue(new Promise((resolve) => { finishSave = resolve; }));
    mockSync.mockResolvedValue({ data: { updated: 2, alreadySynced: 3, conflicts: [{ id: 7, refId: 'TC-7', target: 'NEW-7', reason: 'duplicate ref number within project' }] } });
    await requestPrefixChange();
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));
    expect(mockUpdate).toHaveBeenCalledWith(9, { name: 'Checkout', description: 'Payment flows', tcPrefix: 'NEW' });
    expect(mockSync).not.toHaveBeenCalled();
    finishSave({ data: {} });
    await screen.findByText('Prefix saved. Some test cases were not updated.');
    expect(screen.getByText('Synchronization complete: 2 updated, 3 already in sync, 1 skipped.')).toBeTruthy();
    expect(mockSync).toHaveBeenCalledWith(9);
    expect(screen.getByRole('link', { name: 'TC-7', hidden: true }).getAttribute('href')).toBe('/projects/9/test-cases/7');
  });

  it('does not synchronize when saving settings fails', async () => {
    mockUpdate.mockRejectedValue(new Error('Save failed'));
    await requestPrefixChange();
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));
    await screen.findByText('Save failed');
    expect(mockSync).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('reports a saved prefix with sync failure and retries without saving again', async () => {
    mockSync.mockRejectedValueOnce(new Error('Sync unavailable'));
    await requestPrefixChange();
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));
    await screen.findByText('Prefix saved, but reference synchronization failed.');
    expect(screen.getByRole('alert').textContent).toContain('Sync unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Retry synchronization' }));
    await screen.findByText('Prefix saved. All test case references are in sync.');
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('blocks prefix changes without test case write permission', async () => {
    mockScope.mockReturnValue(false);
    await requestPrefixChange();
    expect(screen.getByText(/You need permission to write test cases/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('confirms resetting the prefix to TC and reports an already-synchronized project', async () => {
    mockSync.mockResolvedValue({ data: { updated: 0, alreadySynced: 4, conflicts: [] } });
    await requestPrefixChange('');
    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));
    await screen.findByText('Synchronization complete: 0 updated, 4 already in sync, 0 skipped.');
    expect(mockUpdate).toHaveBeenCalledWith(9, expect.objectContaining({ tcPrefix: null }));
    expect(screen.queryByText(/Review skipped references/)).toBeNull();
  });

  it('saves other settings without confirmation or sync when the prefix is unchanged', async () => {
    mockScope.mockReturnValue(false);
    render(<ProjectGeneralSettings projectId={9} />);
    await screen.findByDisplayValue('CHK');
    fireEvent.change(screen.getByLabelText('Project Description'), { target: { value: 'Revised' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save General Settings' }));
    await screen.findByText('Project settings updated.');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mockSync).not.toHaveBeenCalled();
  });

  it('loads and renders project data', async () => {
    render(<ProjectGeneralSettings projectId={9} />);

    expect(screen.getByText('Loading...')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
    });

    expect(mockGet).toHaveBeenCalledWith(9);
    expect(screen.getByDisplayValue('Payment flows')).toBeTruthy();
    expect(screen.getByDisplayValue('CHK')).toBeTruthy();
  });

  it('blocks save when project name is empty', async () => {
    render(<ProjectGeneralSettings projectId={9} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Project Name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save General Settings' }));

    await waitFor(() => {
      expect(screen.getByText('Project name is required.')).toBeTruthy();
    });
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('saves with normalized tcPrefix and shows success', async () => {
    mockUpdate.mockResolvedValue({ data: {} });

    render(<ProjectGeneralSettings projectId={9} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Project Name'), { target: { value: 'Checkout V2 ' } });
    fireEvent.change(screen.getByLabelText('Project Description'), { target: { value: ' Revised payment flows ' } });
    fireEvent.change(screen.getByLabelText('TC Ref Prefix'), { target: { value: ' ab12 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save General Settings' }));

    fireEvent.click(screen.getByRole('button', { name: 'Proceed' }));
    await screen.findByText('Prefix saved. All test case references are in sync.');

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(9, {
        name: 'Checkout V2',
        description: 'Revised payment flows',
        tcPrefix: 'AB12',
      });
    });

    expect(mockRefreshProjects).toHaveBeenCalledTimes(1);
    expect(mockSync).toHaveBeenCalledWith(9);
  });

  it('requires exact project name before opening delete dialog', async () => {
    render(<ProjectGeneralSettings projectId={9} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Type project name to confirm'), { target: { value: 'checkout' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }));

    await waitFor(() => {
      expect(screen.getByText('Type "Checkout" to enable project deletion.')).toBeTruthy();
    });

    expect(screen.queryByText('Delete Project')).toBeTruthy();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('deletes project after confirmation and runs side effects', async () => {
    mockDelete.mockResolvedValue({ data: {} });

    render(<ProjectGeneralSettings projectId={9} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue('Checkout')).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('Type project name to confirm'), { target: { value: 'Checkout' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete Project' }));

    const deleteButtons = await screen.findAllByRole('button', { name: 'Delete Project' });
    fireEvent.click(deleteButtons[deleteButtons.length - 1]);

    await waitFor(() => {
      expect(mockDelete).toHaveBeenCalledWith(9);
    });

    expect(mockSetActiveProject).toHaveBeenCalledWith(null);
    expect(mockRefreshProjects).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/projects');
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
