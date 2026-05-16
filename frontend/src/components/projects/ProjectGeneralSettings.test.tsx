import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ProjectGeneralSettings from './ProjectGeneralSettings';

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

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(9, {
        name: 'Checkout V2',
        description: 'Revised payment flows',
        tcPrefix: 'AB12',
      });
    });

    expect(mockRefreshProjects).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Project settings updated.')).toBeTruthy();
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
