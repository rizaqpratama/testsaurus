import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import CucumberSettingsForm from './CucumberSettingsForm';

const { mockGetMe, mockUpdateCucumberSettings } = vi.hoisted(() => ({
  mockGetMe: vi.fn(),
  mockUpdateCucumberSettings: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    getMe: mockGetMe,
    updateCucumberSettings: mockUpdateCucumberSettings,
  },
}));

describe('CucumberSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('shows loading state initially', () => {
    mockGetMe.mockImplementation(() => new Promise(() => {}));
    render(<CucumberSettingsForm />);
    expect(screen.getByText('Loading...')).toBeTruthy();
  });

  it('shows connected badge when credentials exist', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: true } });
    render(<CucumberSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Connected')).toBeTruthy();
    });
  });

  it('shows not configured when no credentials', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: false } });
    render(<CucumberSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });

  it('shows error when saving with missing fields', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: false } });
    render(<CucumberSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('Access Token is required.')).toBeTruthy();
    });
    expect(mockUpdateCucumberSettings).not.toHaveBeenCalled();
  });

  it('shows Client ID required error', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: false } });
    render(<CucumberSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    fireEvent.change(screen.getByPlaceholderText('Paste your Cucumber Studio access token here'), { target: { value: 'token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('Client ID is required.')).toBeTruthy();
    });
  });

  it('saves settings successfully', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: false } });
    mockUpdateCucumberSettings.mockResolvedValue({ data: { hasCucumberCredentials: true } });
    render(<CucumberSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));

    fireEvent.change(screen.getByPlaceholderText('Paste your Cucumber Studio access token here'), { target: { value: 'access-token' } });
    fireEvent.change(screen.getByPlaceholderText('Paste your Cucumber Studio client ID here'), { target: { value: 'client-id' } });
    fireEvent.change(screen.getByPlaceholderText('Paste your Cucumber Studio UID here'), { target: { value: 'uid-value' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockUpdateCucumberSettings).toHaveBeenCalledWith({
        cucumberAccessToken: 'access-token',
        cucumberClientId: 'client-id',
        cucumberUid: 'uid-value',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Settings saved.')).toBeTruthy();
    });
  });

  it('clears settings', async () => {
    mockGetMe.mockResolvedValue({ data: { hasCucumberCredentials: true } });
    mockUpdateCucumberSettings.mockResolvedValue({ data: { hasCucumberCredentials: false } });
    render(<CucumberSettingsForm />);

    await waitFor(() => expect(screen.getByText('Connected')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => {
      expect(mockUpdateCucumberSettings).toHaveBeenCalledWith({ cucumberAccessToken: null, cucumberClientId: null, cucumberUid: null });
    });

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });
});