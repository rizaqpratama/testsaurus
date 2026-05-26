import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import BambooSettingsForm from './BambooSettingsForm';
import { usersApi } from '@/lib/api/users';

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    getMe: vi.fn(),
    updateBambooSettings: vi.fn(),
  },
}));

describe('BambooSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
  });

  it('shows required error when saving without token and no existing token', async () => {
    vi.mocked(usersApi.getMe).mockResolvedValue({ data: { hasBambooToken: false } } as any);
    render(<BambooSettingsForm />);

    await screen.findByText('Not configured');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Personal Access Token is required.')).toBeTruthy();
  });

  it('calls updateBambooSettings with token', async () => {
    vi.mocked(usersApi.getMe).mockResolvedValue({ data: { hasBambooToken: false } } as any);
    vi.mocked(usersApi.updateBambooSettings).mockResolvedValue({ data: { hasBambooToken: true } } as any);
    render(<BambooSettingsForm />);

    const input = await screen.findByPlaceholderText('Paste your Bamboo PAT here');
    fireEvent.change(input, { target: { value: 'pat-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await vi.waitFor(() => {
      expect(usersApi.updateBambooSettings).toHaveBeenCalledWith({ bambooToken: 'pat-1' });
    });
  });
});
