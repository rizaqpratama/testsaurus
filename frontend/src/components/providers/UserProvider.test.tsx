import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import UserProvider from './UserProvider';
import { setAccessToken, ApiError } from '@/lib/api/client';
import { usersApi } from '@/lib/api/users';
import { useAppStore } from '@/store';

vi.mock('@/lib/api/client', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client');
  return {
    ...actual,
    setAccessToken: vi.fn(),
  };
});

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    sync: vi.fn(),
  },
}));

vi.mock('@/store', () => ({
  useAppStore: vi.fn(),
}));

const mockSetAccessToken = vi.mocked(setAccessToken);
const mockSync = vi.mocked(usersApi.sync);
const mockUseAppStore = vi.mocked(useAppStore);
const mockSetCurrentUser = vi.fn();
const mockSetSignupError = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({ setCurrentUser: mockSetCurrentUser, setSignupError: mockSetSignupError });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UserProvider', () => {
  it('calls setAccessToken with the provided token', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="test-token" email="a@b.com" name="Test" />);
    expect(mockSetAccessToken).toHaveBeenCalledWith('test-token');
  });

  it('calls usersApi.sync with email, name, and picture', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="tok" email="a@b.com" name="User" picture="pic.jpg" />);
    expect(mockSync).toHaveBeenCalledWith({ email: 'a@b.com', name: 'User', picture: 'pic.jpg' });
  });

  it('calls usersApi.sync without picture when not provided', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    render(<UserProvider accessToken="tok" email="a@b.com" name="User" />);
    expect(mockSync).toHaveBeenCalledWith({ email: 'a@b.com', name: 'User', picture: undefined });
  });

  it('calls setCurrentUser with sync response data on success', async () => {
    const userData = { id: 1, email: 'a@b.com', name: 'User' };
    mockSync.mockResolvedValue({ data: userData } as any);
    render(<UserProvider accessToken="tok" email="a@b.com" name="User" />);
    await vi.waitFor(() => {
      expect(mockSetCurrentUser).toHaveBeenCalledWith(userData);
    });
  });

  it('marks the user as ready with null and logs when sync rejects', async () => {
    const error = new Error('Failed to fetch');
    mockSync.mockRejectedValue(error);
    render(<UserProvider accessToken="tok" email="a@b.com" name="User" />);
    await waitFor(() => {
      expect(mockSetCurrentUser).toHaveBeenCalledWith(null);
    });
    expect(console.error).toHaveBeenCalledWith('Failed to sync current user', error);
    expect(mockSetSignupError).not.toHaveBeenCalled();
  });

  it('sets the signup error when sync rejects with a 403', async () => {
    const error = new ApiError(403, 'Sign-up is restricted to approved company email domains');
    mockSync.mockRejectedValue(error);
    render(<UserProvider accessToken="tok" email="a@b.com" name="User" />);
    await waitFor(() => {
      expect(mockSetSignupError).toHaveBeenCalledWith('Sign-up is restricted to approved company email domains');
    });
    expect(mockSetCurrentUser).toHaveBeenCalledWith(null);
  });

  it('renders nothing', () => {
    mockSync.mockResolvedValue({ data: { id: 1 } } as any);
    const { container } = render(<UserProvider accessToken="tok" email="a@b.com" name="User" />);
    expect(container.textContent).toBe('');
  });
});
