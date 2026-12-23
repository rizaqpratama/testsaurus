import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import UserProvider from './UserProvider';
import { ApiError, setAccessToken } from '@/lib/api/client';
import { useToastStore } from '@/store/toasts';
import { usersApi } from '@/lib/api/users';
import { capabilitiesApi } from '@/lib/api/capabilities';
import { useAppStore } from '@/store';

vi.mock('@/lib/api/client', () => ({
  setAccessToken: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(public status: number, message: string) { super(message); }
  },
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    sync: vi.fn(),
  },
}));

vi.mock('@/lib/api/capabilities', () => ({
  capabilitiesApi: {
    get: vi.fn(),
  },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

const mockSetAccessToken = vi.mocked(setAccessToken);
const mockSync = vi.mocked(usersApi.sync);
const mockGetCapabilities = vi.mocked(capabilitiesApi.get);
const mockUseAppStore = vi.mocked(useAppStore);
const mockSetCurrentUser = vi.fn();
const mockSetSemanticSearchEnabled = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({
    setCurrentUser: mockSetCurrentUser,
    setSemanticSearchEnabled: mockSetSemanticSearchEnabled,
  });
  mockGetCapabilities.mockResolvedValue({ data: { semanticSearch: true } } as any);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UserProvider', () => {
  it('shows why sign-in was refused', async () => {
    useToastStore.setState({ toasts: [] });
    mockSync.mockRejectedValue(new ApiError(403, 'A verified email is required.'));
    render(<UserProvider accessToken="tok" name="User" />);
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    expect(useToastStore.getState().toasts[0].message).toBe('A verified email is required.');
  });

  it('calls setAccessToken with the provided token', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="test-token" name="Test" />);
    expect(mockSetAccessToken).toHaveBeenCalledWith('test-token');
  });

  it('calls usersApi.sync with name and picture', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="tok" name="User" picture="pic.jpg" />);
    expect(mockSync).toHaveBeenCalledWith({ name: 'User', picture: 'pic.jpg' });
  });

  it('calls usersApi.sync without picture when not provided', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="tok" name="User" />);
    expect(mockSync).toHaveBeenCalledWith({ name: 'User', picture: undefined });
  });

  it('calls setCurrentUser with sync response data on success', async () => {
    const userData = { id: 1, name: 'User' };
    mockSync.mockResolvedValue({ data: userData } as any);
    render(<UserProvider accessToken="tok" name="User" />);
    await vi.waitFor(() => {
      expect(mockSetCurrentUser).toHaveBeenCalledWith(userData);
    });
  });

  it('marks the user as ready with null and logs when sync rejects', async () => {
    const error = new Error('Failed to fetch');
    mockSync.mockRejectedValue(error);
    render(<UserProvider accessToken="tok" name="User" />);
    await waitFor(() => {
      expect(mockSetCurrentUser).toHaveBeenCalledWith(null);
    });
    expect(console.error).toHaveBeenCalledWith('Failed to sync current user', error);
  });

  it('records the server-reported semantic search capability', async () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    mockGetCapabilities.mockResolvedValue({ data: { semanticSearch: false } } as any);
    render(<UserProvider accessToken="tok" name="User" />);

    await waitFor(() => {
      expect(mockSetSemanticSearchEnabled).toHaveBeenCalledWith(false);
    });
  });

  it('settles the capability to false when the probe fails', async () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    mockGetCapabilities.mockRejectedValue(new Error('offline'));
    render(<UserProvider accessToken="tok" name="User" />);

    // Left null, AI controls would sit indefinitely in an indeterminate state.
    await waitFor(() => {
      expect(mockSetSemanticSearchEnabled).toHaveBeenCalledWith(false);
    });
  });

  it('renders nothing', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    const { container } = render(<UserProvider accessToken="tok" name="User" />);
    expect(container.textContent).toBe('');
  });
});
