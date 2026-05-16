import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import CreateApiKeyModal from './CreateApiKeyModal';
import type { ApiKey } from '@/lib/api/users';

const { mockCreateApiKey } = vi.hoisted(() => ({
  mockCreateApiKey: vi.fn(),
}));

vi.mock('@/lib/api/users', () => ({
  usersApi: {
    createApiKey: mockCreateApiKey,
  },
}));

describe('CreateApiKeyModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  const renderModal = (onClose = vi.fn(), onCreated = vi.fn()) =>
    render(<CreateApiKeyModal onClose={onClose} onCreated={onCreated} />);

  it('renders modal with all fields', async () => {
    renderModal();

    expect(screen.getByText('Create API Key')).toBeTruthy();
    expect(screen.getByPlaceholderText('e.g. GitHub Actions CI')).toBeTruthy();
    expect(screen.getByPlaceholderText('Leave empty for no expiration')).toBeTruthy();
  });

  it('toggles scope selection', async () => {
    renderModal();

    const readTestCasesBtn = screen.getByRole('button', { name: 'Read Test Cases' });
    fireEvent.click(readTestCasesBtn);

    await waitFor(() => {
      expect(readTestCasesBtn.className).toContain('bg-[var(--primary)]/12');
    });

    fireEvent.click(readTestCasesBtn);
    await waitFor(() => {
      expect(readTestCasesBtn.className).not.toContain('bg-[var(--primary)]/12');
    });
  });

  it('pre-selects default scopes on render', async () => {
    renderModal();

    const writeBtn = screen.getByRole('button', { name: 'Write Test Cases' });
    const readBtn = screen.getByRole('button', { name: 'Read Test Runs' });
    expect(writeBtn.className).toContain('bg-[var(--primary)]/12');
    expect(readBtn.className).toContain('bg-[var(--primary)]/12');
  });

  it('shows error when creating without name', async () => {
    renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText('Name is required.')).toBeTruthy();
    });
    expect(mockCreateApiKey).not.toHaveBeenCalled();
  });

  it('shows error when creating with no scopes selected', async () => {
    renderModal();

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Test Key' } });

    const writeBtn = screen.getByRole('button', { name: 'Write Test Cases' });
    const readRunsBtn = screen.getByRole('button', { name: 'Read Test Runs' });
    fireEvent.click(writeBtn);
    fireEvent.click(readRunsBtn);

    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText(/At least one scope is required/i)).toBeTruthy();
    });
  });

  it('creates API key and calls onCreated', async () => {
    const onCreated = vi.fn();
    mockCreateApiKey.mockResolvedValue({
      data: {
        key: { id: 10, name: 'Test', keyPrefix: 'tsk_', scopes: ['WRITE_TEST_CASES'], lastUsedAt: null, expiresAt: null } as ApiKey,
        plainKey: 'tsk_live_abc123',
      },
    });

    renderModal(vi.fn(), onCreated);

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Test Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(mockCreateApiKey).toHaveBeenCalledWith({
        name: 'Test Key',
        scopes: ['WRITE_TEST_CASES', 'READ_TEST_RUNS'],
        expiresInDays: undefined,
      });
    });

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalled();
    });
  });

  it('creates API key with expiration days', async () => {
    const onCreated = vi.fn();
    mockCreateApiKey.mockResolvedValue({
      data: {
        key: { id: 10, name: 'Test', keyPrefix: 'tsk_', scopes: ['READ_TEST_CASES'], lastUsedAt: null, expiresAt: null } as ApiKey,
        plainKey: 'tsk_live_abc',
      },
    });

    renderModal(vi.fn(), onCreated);

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Temp Key' } });
    fireEvent.change(screen.getByPlaceholderText('Leave empty for no expiration'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(mockCreateApiKey).toHaveBeenCalledWith({
        name: 'Temp Key',
        scopes: ['WRITE_TEST_CASES', 'READ_TEST_RUNS'],
        expiresInDays: 30,
      });
    });
  });

  it('shows error on API failure', async () => {
    mockCreateApiKey.mockRejectedValue(new Error('Creation failed'));

    renderModal();

    fireEvent.change(screen.getByPlaceholderText('e.g. GitHub Actions CI'), { target: { value: 'Test Key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Key' }));

    await waitFor(() => {
      expect(screen.getByText('Creation failed')).toBeTruthy();
    });
  });

  it('closes modal on cancel', async () => {
    const onClose = vi.fn();
    renderModal(onClose);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
