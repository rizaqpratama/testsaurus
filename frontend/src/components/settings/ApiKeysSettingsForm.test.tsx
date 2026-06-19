import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ApiKeysSettingsForm from './ApiKeysSettingsForm';
import type { ApiKey } from '@/lib/api/users';

const { mockListApiKeys, mockRevokeApiKey, mockGetMyEffectiveScopes } = vi.hoisted(() => ({
  mockListApiKeys: vi.fn(),
  mockRevokeApiKey: vi.fn(),
  mockGetMyEffectiveScopes: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    listApiKeys: mockListApiKeys,
    revokeApiKey: mockRevokeApiKey,
    getMyEffectiveScopes: mockGetMyEffectiveScopes,
  },
}));

const mockClipboard = { writeText: vi.fn().mockResolvedValue(undefined) };
Object.defineProperty(navigator, 'clipboard', { value: mockClipboard, writable: true });

function makeApiKey(overrides: Partial<ApiKey> = {}): ApiKey {
  return {
    id: 1,
    name: 'Default Key',
    keyPrefix: 'tsk_default',
    scopes: ['READ_TEST_CASES'],
    projectIds: null,
    expiresAt: null,
    lastUsedAt: null,
    createdAt: '2024-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('ApiKeysSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetMyEffectiveScopes.mockResolvedValue({ data: ['READ_TEST_CASES', 'WRITE_TEST_CASES'] });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows loading state initially', () => {
    mockListApiKeys.mockImplementation(() => new Promise(() => {}));
    render(<ApiKeysSettingsForm />);
    expect(screen.getByText('Loading...')).toBeTruthy();
  });

  it('shows empty state when no keys', async () => {
    mockListApiKeys.mockResolvedValue({ data: [] });
    render(<ApiKeysSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('No API keys yet.')).toBeTruthy();
    });
  });

  it('shows keys when loaded', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ name: 'GitHub Actions', keyPrefix: 'tsk_live_abc', scopes: ['WRITE_TEST_CASES', 'READ_TEST_RUNS'], lastUsedAt: '2024-01-01' }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    render(<ApiKeysSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('GitHub Actions')).toBeTruthy();
      expect(screen.getByText(/tsk_live_abc/)).toBeTruthy();
    });
  });

  it('formats scope labels correctly', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 1, name: 'Key A', keyPrefix: 'tsk_a', scopes: ['WRITE_TEST_CASES', 'READ_TEST_RUNS', 'DELETE_TEST_CASES'] }),
      makeApiKey({ id: 2, name: 'Key B', keyPrefix: 'tsk_b', scopes: ['READ_TEST_CASES'] }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    render(<ApiKeysSettingsForm />);

    await waitFor(() => {
      expect(screen.getAllByText('Write Test Cases')).toHaveLength(1);
      expect(screen.getAllByText('Read Test Runs')).toHaveLength(1);
      expect(screen.getAllByText('Delete Test Cases')).toHaveLength(1);
    });
  });

  it('shows "+N more" when more than 3 scopes', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 1, name: 'Key A', keyPrefix: 'tsk_a', scopes: ['READ_TEST_CASES', 'WRITE_TEST_CASES', 'READ_TEST_RUNS', 'DELETE_TEST_CASES'] }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    render(<ApiKeysSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('+1 more')).toBeTruthy();
    });
  });

  it('revokes key after dialog confirm', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 5, name: 'Old Key', keyPrefix: 'tsk_5' }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    mockRevokeApiKey.mockResolvedValue({ data: undefined });

    render(<ApiKeysSettingsForm />);

    await waitFor(() => expect(screen.getByText('Old Key')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    fireEvent.click(await screen.findByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(mockRevokeApiKey).toHaveBeenCalledWith(5);
    });
  });

  it('does not revoke key when dialog cancel is clicked', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 5, name: 'Old Key', keyPrefix: 'tsk_5' }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });

    render(<ApiKeysSettingsForm />);

    await waitFor(() => expect(screen.getByText('Old Key')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    fireEvent.click(await screen.findByTestId('confirm-dialog-cancel'));

    expect(mockRevokeApiKey).not.toHaveBeenCalled();
  });

  it('shows revoke error dialog when API revoke fails', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 5, name: 'Bad Key', keyPrefix: 'tsk_5' }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    mockRevokeApiKey.mockRejectedValue(new Error('boom'));

    render(<ApiKeysSettingsForm />);

    await waitFor(() => expect(screen.getByText('Bad Key')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    fireEvent.click(await screen.findByTestId('confirm-dialog-confirm'));

    expect(await screen.findByText('Revoke failed')).toBeTruthy();
    expect(await screen.findByText('Failed to revoke API key.')).toBeTruthy();
  });

  it('shows "Create Key" button and opens modal', async () => {
    mockListApiKeys.mockResolvedValue({ data: [] });
    render(<ApiKeysSettingsForm />);

    await waitFor(() => screen.getByText('No API keys yet.'));
    const btn = screen.getByRole('button', { name: 'Create Key' });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(screen.getByText('Create API Key')).toBeTruthy();
    });
  });

  it('starts revoke request after confirm', async () => {
    const keys: ApiKey[] = [
      makeApiKey({ id: 5, name: 'Revoke Key', keyPrefix: 'tsk_5' }),
    ];
    mockListApiKeys.mockResolvedValue({ data: keys });
    mockRevokeApiKey.mockImplementation(() => new Promise((r) => setTimeout(r, 100)));

    render(<ApiKeysSettingsForm />);

    await waitFor(() => expect(screen.getByText('Revoke Key')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    fireEvent.click(await screen.findByTestId('confirm-dialog-confirm'));

    await waitFor(() => {
      expect(mockRevokeApiKey).toHaveBeenCalledWith(5);
    });
  });
});
