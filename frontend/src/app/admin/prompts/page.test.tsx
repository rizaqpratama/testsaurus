import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AdminPromptsPage from './page';
import { promptTemplatesApi } from '@/lib/api/prompt-templates';

const mockVersions = [
  { id: 1, label: 'v1', isActive: true, blockCount: 3, createdAt: '2024-01-01T00:00:00Z', updatedAt: '2024-01-01T00:00:00Z' },
  { id: 2, label: 'v2', isActive: false, blockCount: 5, createdAt: '2024-01-02T00:00:00Z', updatedAt: '2024-01-02T00:00:00Z' },
];

vi.mock('@/lib/api/prompt-templates', () => ({
  promptTemplatesApi: {
    listVersions: vi.fn(),
    activateVersion: vi.fn(),
    deleteVersion: vi.fn(),
    cloneVersion: vi.fn(),
  },
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, description, confirmLabel, onConfirm, onCancel }: any) => {
    if (!open) return null;
    return (
      <div role="dialog" aria-modal="true" data-testid="confirm-dialog">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        <button data-testid="confirm-dialog-confirm" onClick={onConfirm}>{confirmLabel}</button>
        <button data-testid="confirm-dialog-cancel" onClick={onCancel}>Cancel</button>
      </div>
    );
  },
}));

vi.mock('@/components/ui/Modal', () => ({
  default: ({ open, title, children, onClose }: any) => {
    if (!open) return null;
    return (
      <div role="dialog" aria-modal="true" data-testid="modal">
        <h2>{title}</h2>
        <button onClick={onClose}>Close</button>
        {children}
      </div>
    );
  },
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, variant, size, 'data-testid': dataTestId }: any) => (
    <button onClick={onClick} disabled={disabled} data-variant={variant} data-size={size} data-testid={dataTestId}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/Input', () => ({
  default: ({ label, value, onChange, onKeyDown, autoFocus, type, placeholder }: any) => (
    <div>
      {label && <label>{label}</label>}
      <input
        data-testid="clone-input"
        autoFocus={autoFocus}
        type={type}
        placeholder={placeholder}
        value={value || ''}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
    </div>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <div data-testid="spinner">Loading...</div>,
}));

const mockRouterReplace = vi.fn();
const mockRouterPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mockRouterReplace,
    push: mockRouterPush,
  }),
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

import { useAppStore } from '@/store';

const mockUseAppStore = useAppStore as ReturnType<typeof vi.fn>;

describe('AdminPromptsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAppStore.mockReturnValue({
      currentUser: { isSuperAdmin: true },
      userReady: true,
    });
    (promptTemplatesApi.listVersions as ReturnType<typeof vi.fn>).mockResolvedValue({ data: mockVersions });
  });

  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({
      currentUser: { isSuperAdmin: false },
      userReady: true,
    });
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(mockRouterReplace).toHaveBeenCalledWith('/');
    });
  });

  it('shows spinner while loading', () => {
    (promptTemplatesApi.listVersions as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise(() => {})
    );
    render(<AdminPromptsPage />);
    const spinners = screen.getAllByText('Loading...');
    expect(spinners.length).toBeGreaterThan(0);
  });

  it('renders version list after loading', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('v1')[0]).toBeTruthy();
    });
    expect(screen.getAllByText('v2')[0]).toBeTruthy();
  });

  it('shows active status for active version', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Active')[0]).toBeTruthy();
    });
  });

  it('shows inactive status for inactive version', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const inactiveElements = screen.getAllByText('Inactive');
      expect(inactiveElements.length).toBeGreaterThan(0);
    });
  });

  it('shows block counts', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('3')[0]).toBeTruthy();
    });
    expect(screen.getAllByText('5')[0]).toBeTruthy();
  });

  it('shows clone active button when active version exists', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Clone active')[0]).toBeTruthy();
    });
  });

  it('shows edit link for each version', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const editLinks = screen.getAllByText('Edit');
      expect(editLinks.length).toBeGreaterThanOrEqual(2);
    });
  });

  it('shows activate button only for inactive versions', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const activateButtons = screen.getAllByText('Activate');
      expect(activateButtons.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('shows delete button only for inactive versions', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const deleteButtons = screen.getAllByText('Delete');
      expect(deleteButtons.length).toBeGreaterThanOrEqual(1);
    });
  });

  it('calls activateVersion when activate is clicked', async () => {
    (promptTemplatesApi.activateVersion as ReturnType<typeof vi.fn>).mockResolvedValue({});
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const activateButtons = screen.getAllByText('Activate');
      fireEvent.click(activateButtons[0]);
    });
    await waitFor(() => {
      expect(promptTemplatesApi.activateVersion).toHaveBeenCalledWith(2);
    });
  });

  it('opens confirm dialog when delete is clicked', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const deleteButtons = screen.getAllByText('Delete');
      fireEvent.click(deleteButtons[0]);
    });
    await waitFor(() => {
      expect(screen.getByTestId('confirm-dialog')).toBeTruthy();
    });
  });

  it('calls deleteVersion when delete is confirmed', async () => {
    (promptTemplatesApi.deleteVersion as ReturnType<typeof vi.fn>).mockResolvedValue({});
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const deleteButtons = screen.getAllByText('Delete');
      fireEvent.click(deleteButtons[0]);
    });
    await waitFor(() => {
      const confirmButton = screen.getByTestId('confirm-dialog-confirm');
      fireEvent.click(confirmButton);
    });
    await waitFor(() => {
      expect(promptTemplatesApi.deleteVersion).toHaveBeenCalledWith(2);
    });
  });

  it('opens clone modal when clone active is clicked', async () => {
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const cloneButton = screen.getAllByText('Clone active')[0];
      fireEvent.click(cloneButton);
    });
    await waitFor(() => {
      expect(screen.getByTestId('modal')).toBeTruthy();
    });
  });

  it('calls cloneVersion when clone is submitted', async () => {
    (promptTemplatesApi.cloneVersion as ReturnType<typeof vi.fn>).mockResolvedValue({});
    render(<AdminPromptsPage />);
    await waitFor(() => {
      const cloneButton = screen.getAllByText('Clone active')[0];
      fireEvent.click(cloneButton);
    });
    await waitFor(() => {
      const input = screen.getByTestId('clone-input');
      fireEvent.change(input, { target: { value: 'v1-clone' } });
    });
    await waitFor(() => {
      const cloneConfirm = screen.getAllByText('Clone')[0];
      fireEvent.click(cloneConfirm);
    });
    await waitFor(() => {
      expect(promptTemplatesApi.cloneVersion).toHaveBeenCalledWith(1, 'v1-clone');
    });
  });

  it('shows error message when API call fails', async () => {
    (promptTemplatesApi.listVersions as ReturnType<typeof vi.fn>).mockRejectedValue(
      new Error('Network error')
    );
    render(<AdminPromptsPage />);
    await waitFor(() => {
      expect(screen.getAllByText('Network error')[0]).toBeTruthy();
    });
  });
});
