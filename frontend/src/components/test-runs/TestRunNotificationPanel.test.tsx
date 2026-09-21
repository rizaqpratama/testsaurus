import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import TestRunNotificationPanel from './TestRunNotificationPanel';
import { ApiError } from '@/lib/api/client';

vi.mock('@/lib/useProjectScope', () => ({
  useHasScope: vi.fn(() => true),
}));

const mockGet = vi.fn();
const mockPut = vi.fn();

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    getTestRunNotifications: (...args: unknown[]) => mockGet(...args),
    upsertTestRunNotifications: (...args: unknown[]) => mockPut(...args),
    deleteTestRunNotifications: vi.fn(),
    testTestRunNotifications: vi.fn(),
  },
}));

describe('TestRunNotificationPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockRejectedValue(new ApiError(404, 'Not found'));
  });

  afterEach(cleanup);

  it('shows create form when no notification config exists', async () => {
    render(<TestRunNotificationPanel testRunId={42} />);

    await waitFor(() => expect(screen.getByText('Create notifications')).toBeTruthy());
    expect(screen.getByLabelText('Incoming webhook URL')).toBeTruthy();
    expect(screen.getByText(/PR notifications should stay in the GitHub workflow/)).toBeTruthy();
  });

  it('shows a validation error when only a Chat space ID is pasted', async () => {
    render(<TestRunNotificationPanel testRunId={42} />);

    await waitFor(() => expect(screen.getByText('Create notifications')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Incoming webhook URL'), {
      target: { value: 'spaces/AAAAIGq4m5c' },
    });
    fireEvent.click(screen.getByText('Create notifications'));

    await waitFor(() => {
      expect(screen.getByText(/looks like a Chat space ID/i)).toBeTruthy();
    });
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('shows a validation error for an invalid webhook URL before calling the API', async () => {
    render(<TestRunNotificationPanel testRunId={42} />);

    await waitFor(() => expect(screen.getByText('Create notifications')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Incoming webhook URL'), {
      target: { value: 'https://example.com/not-a-chat-webhook' },
    });
    fireEvent.click(screen.getByText('Create notifications'));

    await waitFor(() => {
      expect(screen.getByText(/Use a Google Chat Incoming Webhook URL/i)).toBeTruthy();
    });
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('renders configured summary when notifications exist', async () => {
    mockGet.mockResolvedValue({
      data: {
        testRunId: 42,
        channel: 'google_chat',
        enabled: true,
        webhookConfigured: true,
        webhookSpaceHint: 'spaces/AAAAIGq4m5c',
        lastNotifiedAt: null,
        lastNotifiedExecutionId: null,
        lastError: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    render(<TestRunNotificationPanel testRunId={42} />);

    await waitFor(() => expect(screen.getByText('Edit notifications')).toBeTruthy());
    expect(screen.getByText('spaces/AAAAIGq4m5c')).toBeTruthy();
    expect(screen.getByText('Enabled')).toBeTruthy();
  });
});
