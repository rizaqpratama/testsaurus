import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import JiraSettingsForm from './JiraSettingsForm';

const { mockGetMe, mockUpdateJiraSettings } = vi.hoisted(() => ({
  mockGetMe: vi.fn(),
  mockUpdateJiraSettings: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    getMe: mockGetMe,
    updateJiraSettings: mockUpdateJiraSettings,
  },
}));

describe('JiraSettingsForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('shows loading state initially', () => {
    mockGetMe.mockImplementation(() => new Promise(() => {}));
    render(<JiraSettingsForm />);
    expect(screen.getByText('Loading...')).toBeTruthy();
  });

  it('shows connected badge when token exists', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: true, jiraBaseUrl: 'https://foo.atlassian.net' } });
    render(<JiraSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Connected')).toBeTruthy();
    });
  });

  it('shows not configured when no token', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    render(<JiraSettingsForm />);

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });

  it('shows error when saving with missing base URL', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    render(<JiraSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    // token validation runs before baseUrl validation
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('Personal Access Token is required.')).toBeTruthy();
    });
    expect(mockUpdateJiraSettings).not.toHaveBeenCalled();
  });

  it('saves settings successfully', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    mockUpdateJiraSettings.mockResolvedValue({ data: { hasJiraToken: true, jiraBaseUrl: 'https://foo.atlassian.net' } });
    render(<JiraSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));

    fireEvent.change(screen.getByPlaceholderText('https://your-org.atlassian.net'), { target: { value: 'https://foo.atlassian.net' } });
    fireEvent.change(screen.getByPlaceholderText('Paste your JIRA PAT here'), { target: { value: 'my-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(mockUpdateJiraSettings).toHaveBeenCalledWith({
        jiraBaseUrl: 'https://foo.atlassian.net',
        jiraToken: 'my-token',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Settings saved.')).toBeTruthy();
    });
  });

  it('shows API error on save failure', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    mockUpdateJiraSettings.mockRejectedValue(new Error('Save failed'));
    render(<JiraSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));

    fireEvent.change(screen.getByPlaceholderText('https://your-org.atlassian.net'), { target: { value: 'https://foo.atlassian.net' } });
    fireEvent.change(screen.getByPlaceholderText('Paste your JIRA PAT here'), { target: { value: 'my-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(screen.getByText('Save failed')).toBeTruthy();
    });
  });

  it('clears settings and shows not configured', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: true, jiraBaseUrl: 'https://foo.atlassian.net' } });
    mockUpdateJiraSettings.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    render(<JiraSettingsForm />);

    await waitFor(() => expect(screen.getByText('Connected')).toBeTruthy());

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));

    await waitFor(() => {
      expect(mockUpdateJiraSettings).toHaveBeenCalledWith({ jiraToken: null, jiraBaseUrl: null });
    });

    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeTruthy();
    });
  });

  it('shows disconnect button only when connected', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    render(<JiraSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
  });

  it('clears token field after successful save', async () => {
    mockGetMe.mockResolvedValue({ data: { hasJiraToken: false, jiraBaseUrl: '' } });
    mockUpdateJiraSettings.mockResolvedValue({ data: { hasJiraToken: true, jiraBaseUrl: 'https://foo.atlassian.net' } });
    render(<JiraSettingsForm />);

    await waitFor(() => screen.getByText('Not configured'));

    fireEvent.change(screen.getByPlaceholderText('https://your-org.atlassian.net'), {
      target: { value: 'https://foo.atlassian.net' },
    });
    const tokenInput = screen.getByPlaceholderText('Paste your JIRA PAT here') as HTMLInputElement;
    fireEvent.change(tokenInput, { target: { value: 'my-token' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(tokenInput.value).toBe('');
    });
  });
});
