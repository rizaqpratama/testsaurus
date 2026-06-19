import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ConfluenceSettingsForm from './ConfluenceSettingsForm';

const { mockGetMe, mockUpdateConfluenceSettings } = vi.hoisted(() => ({
  mockGetMe: vi.fn(),
  mockUpdateConfluenceSettings: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    getMe: mockGetMe,
    updateConfluenceSettings: mockUpdateConfluenceSettings,
  },
}));

describe('ConfluenceSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('shows loading state initially', () => {
    mockGetMe.mockImplementation(() => new Promise(() => {}));
    render(<ConfluenceSettingsForm />);
    expect(screen.getByText('Loading...')).toBeTruthy();
  });

  it('shows connected badge when token exists', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: true, confluenceBaseUrl: 'https://foo.atlassian.net', confluenceEmail: 'a@b.com' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Connected')).toBeTruthy();
    });
  });

  it('shows not configured when no token', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: false, confluenceBaseUrl: '', confluenceEmail: '' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });

  it('shows error when saving with missing fields', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: false, confluenceBaseUrl: '', confluenceEmail: '' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText(/API Token is required/i)).toBeTruthy();
    });
    expect(mockUpdateConfluenceSettings).not.toHaveBeenCalled();
  });

  it('saves settings successfully', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: false, confluenceBaseUrl: '', confluenceEmail: '' } });
    mockUpdateConfluenceSettings.mockResolvedValue({ data: { hasConfluenceToken: true, confluenceBaseUrl: 'https://foo.atlassian.net', confluenceEmail: 'a@b.com' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));

    fireEvent.change(screen.getByPlaceholderText('https://your-org.atlassian.net'), { target: { value: 'https://foo.atlassian.net' } });
    fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: 'a@b.com' } });
    fireEvent.change(screen.getByPlaceholderText('Paste your Atlassian API token here'), { target: { value: 'token123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockUpdateConfluenceSettings).toHaveBeenCalledWith({
        confluenceBaseUrl: 'https://foo.atlassian.net',
        confluenceEmail: 'a@b.com',
        confluenceToken: 'token123',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Settings saved.')).toBeTruthy();
    });
  });

  it('clears settings', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: true, confluenceBaseUrl: 'https://foo.atlassian.net', confluenceEmail: 'a@b.com' } });
    mockUpdateConfluenceSettings.mockResolvedValue({ data: { hasConfluenceToken: false, confluenceBaseUrl: '', confluenceEmail: '' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => expect(screen.getByText('Connected')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => {
      expect(mockUpdateConfluenceSettings).toHaveBeenCalledWith({ confluenceToken: null, confluenceBaseUrl: null, confluenceEmail: null });
    });

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });

  it('hides disconnect button when not connected', async () => {
    mockGetMe.mockResolvedValue({ data: { hasConfluenceToken: false, confluenceBaseUrl: '', confluenceEmail: '' } });
    render(<ConfluenceSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });
});
