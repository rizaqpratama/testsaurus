import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import AdminUsersPage from './page';

const { mockReplace, mockUseAppStore, mockListUsers, mockUpdateSuperAdmin } = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockUseAppStore: vi.fn(),
  mockListUsers: vi.fn(),
  mockUpdateSuperAdmin: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

vi.mock('@/store', () => ({
  useAppStore: () => mockUseAppStore(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    listUsers: (...args: any[]) => mockListUsers(...args),
    updateSuperAdmin: (...args: any[]) => mockUpdateSuperAdmin(...args),
  },
}));

function makeUser(overrides: Record<string, unknown> = {}) {
  return {
    id: 1,
    auth0Sub: 'auth0|user1',
    email: 'user1@example.com',
    name: 'User One',
    isSuperAdmin: false,
    roleId: null,
    role: null,
    jiraBaseUrl: null,
    hasJiraToken: false,
    confluenceBaseUrl: null,
    confluenceEmail: null,
    hasConfluenceToken: false,
    createdAt: '2026-05-16T00:00:00.000Z',
    updatedAt: '2026-05-16T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({
    userReady: true,
    currentUser: { id: 1, isSuperAdmin: true },
  });
  mockListUsers.mockResolvedValue({
    data: [
      makeUser({ id: 1, name: 'Current User', email: 'me@example.com', isSuperAdmin: true }),
      makeUser({ id: 2, name: 'Regular User', email: 'user@example.com', isSuperAdmin: false }),
    ],
  });
  mockUpdateSuperAdmin.mockResolvedValue({
    data: makeUser({ id: 2, name: 'Regular User', email: 'user@example.com', isSuperAdmin: true }),
  });
});

afterEach(() => {
  cleanup();
});

describe('AdminUsersPage', () => {
  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { id: 1, isSuperAdmin: false } });
    render(<AdminUsersPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('shows loading state before users are loaded', () => {
    mockListUsers.mockImplementation(() => new Promise(() => {}));
    render(<AdminUsersPage />);
    expect(screen.getByText(/Loading/i)).toBeTruthy();
  });

  it('loads and renders users list', async () => {
    render(<AdminUsersPage />);
    expect(await screen.findByText('Current User')).toBeTruthy();
    expect(screen.getByText('Regular User')).toBeTruthy();
    expect(mockListUsers).toHaveBeenCalled();
  });

  it('does not show self-toggle action for current user', async () => {
    render(<AdminUsersPage />);
    await screen.findByText('Current User');

    const currentUserRow = screen.getByText('Current User').closest('tr') as HTMLTableRowElement;
    expect(within(currentUserRow).queryByRole('button')).toBeNull();
  });

  it('toggles super admin for another user', async () => {
    render(<AdminUsersPage />);
    await screen.findByText('Regular User');

    fireEvent.click(screen.getByRole('button', { name: 'Make super admin' }));

    await waitFor(() => expect(mockUpdateSuperAdmin).toHaveBeenCalledWith(2, true));
    await waitFor(() => expect(screen.getByText('Super Admin')).toBeTruthy());
  });

  it('shows error when toggle fails', async () => {
    mockUpdateSuperAdmin.mockRejectedValueOnce(new Error('Update failed'));
    render(<AdminUsersPage />);
    await screen.findByText('Regular User');

    fireEvent.click(screen.getByRole('button', { name: 'Make super admin' }));

    await waitFor(() => expect(screen.getByText('Update failed')).toBeTruthy());
  });
});

