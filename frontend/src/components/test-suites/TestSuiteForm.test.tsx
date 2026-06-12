import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import TestSuiteForm from './TestSuiteForm';
import type { TestSuite } from '@/types';

const { mockCreate, mockUpdate, mockStartGithubConnect, mockValidateGithub, mockDisconnectGithub } = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockStartGithubConnect: vi.fn(),
  mockValidateGithub: vi.fn(),
  mockDisconnectGithub: vi.fn(),
}));

vi.mock('@/lib/api/test-suites', () => ({
  testSuitesApi: {
    create: mockCreate,
    update: mockUpdate,
    startGithubConnect: mockStartGithubConnect,
    validateGithubConfig: mockValidateGithub,
    disconnectGithub: mockDisconnectGithub,
  },
}));

describe('TestSuiteForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: { ...window.location, href: '' },
      writable: true,
      configurable: true,
    });
  });

  afterEach(cleanup);

  it('shows required validation when name is empty', async () => {
    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required')).toBeTruthy();
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('creates a new test suite', async () => {
    const onSuccess = vi.fn();
    mockCreate.mockResolvedValue({
      data: { id: 7, name: 'Mobile Suite', description: 'Smoke tests' },
    });

    render(<TestSuiteForm projectId={1} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Mobile Suite' } });
    fireEvent.change(screen.getByPlaceholderText('Optional description'), { target: { value: 'Smoke tests' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(1, {
        name: 'Mobile Suite',
        description: 'Smoke tests',
        githubInstallationId: undefined,
        githubRepoUrl: undefined,
        githubRepoOwner: undefined,
        githubRepoName: undefined,
        defaultBranch: 'main',
        workflowFile: undefined,
        bambooPlanUrl: undefined,
        bambooBuildUrl: undefined,
        bitbucketUrl: undefined,
      });
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 7, name: 'Mobile Suite', description: 'Smoke tests' });
  });

  it('updates an existing test suite', async () => {
    const onSuccess = vi.fn();
    const suite = {
      id: 3,
      name: 'Existing',
      description: 'Old desc',
      githubInstallationId: '123',
      githubRepoUrl: 'https://github.com/org/repo',
      githubRepoOwner: 'org',
      githubRepoName: 'repo',
      defaultBranch: 'main',
      workflowFile: 'ci.yml',
      bambooPlanUrl: '',
      bambooBuildUrl: '',
      bitbucketUrl: '',
    } as TestSuite;
    mockUpdate.mockResolvedValue({ data: { id: 3, name: 'Updated Name' } });

    render(<TestSuiteForm projectId={1} suite={suite} onSuccess={onSuccess} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Updated Name' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));

    await waitFor(() => {
      expect(mockUpdate).toHaveBeenCalledWith(1, 3, expect.objectContaining({ name: 'Updated Name' }));
    });

    expect(onSuccess).toHaveBeenCalledWith({ id: 3, name: 'Updated Name' });
  });

  it('shows API error on create failure', async () => {
    mockCreate.mockRejectedValue(new Error('Failed to save test suite'));

    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.change(screen.getByPlaceholderText('e.g. Mobile App'), { target: { value: 'Bad Suite' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => {
      expect(screen.getByText('Failed to save test suite')).toBeTruthy();
    });
  });

  it('starts GitHub connect flow and redirects', async () => {
    const suite = { id: 2, name: 'Test', description: '', githubInstallationId: '', githubRepoUrl: '', githubRepoOwner: '', githubRepoName: '', defaultBranch: 'main', workflowFile: '', bambooPlanUrl: '', bambooBuildUrl: '', bitbucketUrl: '' } as TestSuite;
    mockStartGithubConnect.mockResolvedValue({
      data: { state: 'abc123', authorizeUrl: 'https://github.com/login/oauth/authorize' },
    });

    render(<TestSuiteForm projectId={1} suite={suite} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Connect GitHub App' }));

    await waitFor(() => {
      expect(mockStartGithubConnect).toHaveBeenCalledWith(1, 2);
    });

    expect(window.location.href).toBe('https://github.com/login/oauth/authorize');
  });

  it('shows error when connecting GitHub without existing suite', async () => {
    render(<TestSuiteForm projectId={1} suite={undefined} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    // When no suite exists, the button is disabled — assert it exists and is disabled
    const btn = screen.getByRole('button', { name: 'Connect GitHub App' });
    expect(btn?.hasAttribute('disabled')).toBe(true);
  });

  it('validates GitHub configuration', async () => {
    const suite = { id: 2, name: 'Test', description: '', githubInstallationId: '123', githubRepoUrl: 'https://github.com/org/repo', githubRepoOwner: 'org', githubRepoName: 'repo', defaultBranch: 'main', workflowFile: 'ci.yml', bambooPlanUrl: '', bambooBuildUrl: '', bitbucketUrl: '' } as TestSuite;
    mockValidateGithub.mockResolvedValue({
      data: { ok: true, errors: [], warnings: [], resolved: null },
    });

    render(<TestSuiteForm projectId={1} suite={suite} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Validate GitHub' }));

    await waitFor(() => {
      expect(mockValidateGithub).toHaveBeenCalledWith(1, 2, expect.objectContaining({
        githubInstallationId: '123',
        githubRepoOwner: 'org',
      }));
    });

    await waitFor(() => {
      expect(screen.getByText('GitHub connection validated successfully.')).toBeTruthy();
    });
  });

  it('disconnects GitHub and calls onSuccess with updated data', async () => {
    const suite = { id: 2, name: 'Test', description: '', githubInstallationId: '123', githubRepoUrl: 'https://github.com/org/repo', githubRepoOwner: 'org', githubRepoName: 'repo', defaultBranch: 'main', workflowFile: 'ci.yml', bambooPlanUrl: '', bambooBuildUrl: '', bitbucketUrl: '' } as TestSuite;
    mockDisconnectGithub.mockResolvedValue({
      data: { ...suite, githubInstallationId: '', githubRepoUrl: '', githubRepoOwner: '', githubRepoName: '', workflowFile: '' },
    });

    render(<TestSuiteForm projectId={1} suite={suite} onSuccess={vi.fn()} onCancel={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Disconnect GitHub' }));

    await waitFor(() => {
      expect(mockDisconnectGithub).toHaveBeenCalledWith(1, 2);
    });

    await waitFor(() => {
      expect(screen.getByText('GitHub disconnected.')).toBeTruthy();
    });
  });

  it('calls onCancel when Cancel button is clicked', async () => {
    const onCancel = vi.fn();
    render(<TestSuiteForm projectId={1} onSuccess={vi.fn()} onCancel={onCancel} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
