import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import CreateApiKeyModal from './CreateApiKeyModal';
import type { ApiKey } from '@/lib/api/users';

const { mockCreateApiKey, mockGetMyEffectiveScopes, ALL_SCOPES } = vi.hoisted(() => {
  const scopes = [
    'READ_TEST_CASES', 'WRITE_TEST_CASES', 'DELETE_TEST_CASES',
    'READ_TEST_RUNS', 'WRITE_TEST_RUNS', 'DELETE_TEST_RUNS', 'EXECUTE_TEST_RUNS',
    'READ_TAGS', 'WRITE_TAGS', 'DELETE_TAGS',
    'READ_FOLDERS', 'WRITE_FOLDERS', 'DELETE_FOLDERS',
    'READ_EMBEDDED_SCENARIOS', 'WRITE_EMBEDDED_SCENARIOS', 'DELETE_EMBEDDED_SCENARIOS',
    'MANAGE_PROJECT_BACKUPS', 'RESTORE_PROJECT_BACKUPS',
    'READ_PRODUCT_KNOWLEDGE', 'WRITE_PRODUCT_KNOWLEDGE', 'DELETE_PRODUCT_KNOWLEDGE',
  ];
  return {
    mockCreateApiKey: vi.fn(),
    mockGetMyEffectiveScopes: vi.fn().mockResolvedValue({ data: scopes }),
    ALL_SCOPES: scopes,
  };
});

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    createApiKey: mockCreateApiKey,
    getMyEffectiveScopes: mockGetMyEffectiveScopes,
  },
}));

vi.mock('@/store', () => ({
  useAppStore: (selector: (s: any) => any) =>
    selector({ currentUser: { isSuperAdmin: false } }),
}));

describe('CreateApiKeyModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  const renderModal = (onClose = vi.fn(), onCreated = vi.fn()) =>
    render(<CreateApiKeyModal onClose={onClose} onCreated={onCreated} />);

  const waitForScopesLoaded = async () => {
    await waitFor(() => {
      expect(screen.queryByText('Loading scopes…')).toBeNull();
    });
  };

  it('renders modal with all fields', async () => {
    renderModal();

    expect(screen.getByText('Create API Key')).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. GitHub Actions CI')).toBeTruthy();
    expect(screen.getByPlaceholderText('Leave empty for no expiration')).toBeTruthy();
    await waitForScopesLoaded();
  });

  it('defaults to "Same as my scopes" mode', async () => {
    renderModal();
    await waitForScopesLoaded();

    const userBtn = screen.getByRole('button', { name: 'Same as my scopes' });
    expect(userBtn.className).toContain('bg-[var(--primary)]/12');
    expect(screen.getByText(/Key will have all 21 scopes/)).toBeTruthy();
  });

  it('does not show scope pills in "Same as my scopes" mode', async () => {
    renderModal();
    await waitForScopesLoaded();

    expect(screen.queryByRole('button', { name: 'Read Test Cases' })).toBeNull();
  });

  it('shows scope pills when "Custom scopes" is selected', async () => {
    renderModal();
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Custom scopes' }));

    expect(screen.getByRole('button', { name: 'Read Test Cases' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Write Test Cases' })).toBeTruthy();
  });

  it('toggles scope selection in custom mode', async () => {
    renderModal();
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Custom scopes' }));

    const readBtn = screen.getByRole('button', { name: 'Read Test Cases' });
    fireEvent.click(readBtn);

    await waitFor(() => {
      expect(readBtn.className).toContain('bg-[var(--primary)]/12');
    });

    fireEvent.click(readBtn);
    await waitFor(() => {
      expect(readBtn.className).not.toContain('bg-[var(--primary)]/12');
    });
  });

  it('shows error when creating without name', async () => {
    renderModal();
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required.')).toBeTruthy();
    });
    expect(mockCreateApiKey).not.toHaveBeenCalled();
  });

  it('sends all user scopes when using "Same as my scopes" mode', async () => {
    const onCreated = vi.fn();
    mockCreateApiKey.mockResolvedValue({
      data: {
        key: { id: 10, name: 'Test', keyPrefix: 'tsk_', scopes: ALL_SCOPES, lastUsedAt: null, expiresAt: null } as ApiKey,
        plainKey: 'tsk_live_abc123',
      },
    });

    renderModal(vi.fn(), onCreated);
    await waitForScopesLoaded();

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'CI Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(mockCreateApiKey).toHaveBeenCalledWith({
        name: 'CI Key',
        scopes: ALL_SCOPES,
        expiresInDays: undefined,
      });
    });

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
  });

  it('sends only selected scopes when using custom mode', async () => {
    const onCreated = vi.fn();
    mockCreateApiKey.mockResolvedValue({
      data: {
        key: { id: 10, name: 'Test', keyPrefix: 'tsk_', scopes: ['READ_TEST_CASES'], lastUsedAt: null, expiresAt: null } as ApiKey,
        plainKey: 'tsk_live_abc',
      },
    });

    renderModal(vi.fn(), onCreated);
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Custom scopes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Read Test Cases' }));

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Custom Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(mockCreateApiKey).toHaveBeenCalledWith({
        name: 'Custom Key',
        scopes: ['READ_TEST_CASES'],
        expiresInDays: undefined,
      });
    });
  });

  it('shows error when creating with no scopes selected in custom mode', async () => {
    renderModal();
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Custom scopes' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Test Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText(/At least one scope is required/i)).toBeTruthy();
    });
  });

  it('creates API key with expiration days', async () => {
    const onCreated = vi.fn();
    mockCreateApiKey.mockResolvedValue({
      data: {
        key: { id: 10, name: 'Test', keyPrefix: 'tsk_', scopes: ALL_SCOPES, lastUsedAt: null, expiresAt: null } as ApiKey,
        plainKey: 'tsk_live_abc',
      },
    });

    renderModal(vi.fn(), onCreated);
    await waitForScopesLoaded();

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Temp Key' } });
    fireEvent.change(screen.getByPlaceholderText('Leave empty for no expiration'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(mockCreateApiKey).toHaveBeenCalledWith({
        name: 'Temp Key',
        scopes: ALL_SCOPES,
        expiresInDays: 30,
      });
    });
  });

  it('shows error on API failure', async () => {
    mockCreateApiKey.mockRejectedValue(new Error('Creation failed'));

    renderModal();
    await waitForScopesLoaded();

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Test Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText('Creation failed')).toBeTruthy();
    });
  });

  it('closes modal on cancel', async () => {
    const onClose = vi.fn();
    renderModal(onClose);
    await waitForScopesLoaded();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
