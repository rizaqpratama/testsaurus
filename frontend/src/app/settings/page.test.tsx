import { describe, it, expect, vi, beforeEach } from 'vitest';
import SettingsPage from './page';

const { mockRedirect } = vi.hoisted(() => ({
  mockRedirect: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  redirect: (...args: any[]) => mockRedirect(...args),
}));

describe('SettingsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects to profile settings', () => {
    SettingsPage();
    expect(mockRedirect).toHaveBeenCalledWith('/settings/profile');
  });
});

