import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ProfilePage from './page';

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock('@/lib/auth0', () => ({
  auth0: {
    getSession: (...args: any[]) => mockGetSession(...args),
  },
}));

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders user profile when logged in', async () => {
    mockGetSession.mockResolvedValue({
      user: {
        name: 'Jane Doe',
        email: 'jane@example.com',
        email_verified: true,
        picture: 'https://example.com/avatar.png',
      },
    });

    render(await ProfilePage());

    expect(screen.getByText('Profile')).toBeTruthy();
    expect(screen.getByText('Jane Doe')).toBeTruthy();
    expect(screen.getByText('jane@example.com')).toBeTruthy();
    expect(screen.getByText('Email verified')).toBeTruthy();
  });

  it('renders not logged in state without session', async () => {
    mockGetSession.mockResolvedValue(null);
    render(await ProfilePage());
    expect(screen.getByText('Not logged in')).toBeTruthy();
  });
});

