import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProjectArchivalSettings from './ProjectArchivalSettings';

const {
  mockList,
  mockCreate,
  mockUpdate,
  mockRemove,
  mockTrigger,
  mockExecutions,
} = vi.hoisted(() => ({
  mockList: vi.fn(),
  mockCreate: vi.fn(),
  mockUpdate: vi.fn(),
  mockRemove: vi.fn(),
  mockTrigger: vi.fn(),
  mockExecutions: vi.fn(),
}));

vi.mock('@/lib/api/test-run-archival-policies', () => ({
  testRunArchivalPoliciesApi: {
    list: (...args: any[]) => mockList(...args),
    create: (...args: any[]) => mockCreate(...args),
    update: (...args: any[]) => mockUpdate(...args),
    remove: (...args: any[]) => mockRemove(...args),
    trigger: (...args: any[]) => mockTrigger(...args),
    executions: (...args: any[]) => mockExecutions(...args),
  },
}));

describe('ProjectArchivalSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockList.mockResolvedValue({ data: [] });
    mockExecutions.mockResolvedValue({ data: [] });
    mockCreate.mockResolvedValue({ data: {} });
    mockUpdate.mockResolvedValue({ data: {} });
    mockRemove.mockResolvedValue({ data: { deleted: true } });
    mockTrigger.mockResolvedValue({ data: {} });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders an empty state when no policies exist', async () => {
    render(<ProjectArchivalSettings projectId={14} />);

    expect(await screen.findByText('No archival policies yet. Add one to clean up old test runs automatically.')).toBeTruthy();
  });

  it('serializes create payload criteria correctly', async () => {
    render(<ProjectArchivalSettings projectId={14} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add Policy' }));
    fireEvent.change(screen.getByLabelText('Policy name'), { target: { value: 'Archive manual failures' } });
    fireEvent.change(screen.getByLabelText('Cron expression'), { target: { value: '0 3 * * *' } });
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Asia/Jakarta' } });
    fireEvent.change(screen.getByLabelText('Older than days'), { target: { value: '45' } });
    fireEvent.change(screen.getByLabelText('Status filter'), { target: { value: 'in' } });
    fireEvent.click(screen.getByLabelText('Failed'));
    fireEvent.change(screen.getByLabelText('Name filter'), { target: { value: 'matches' } });
    fireEvent.change(screen.getByLabelText('Name pattern'), { target: { value: 'nightly' } });
    fireEvent.change(screen.getByLabelText('Execution mode'), { target: { value: 'manual' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Policy' }));

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(14, {
        name: 'Archive manual failures',
        cronExpression: '0 3 * * *',
        timezone: 'Asia/Jakarta',
        isEnabled: true,
        olderThanDays: 45,
        statusMode: 'in',
        statuses: ['failed'],
        nameMode: 'matches',
        namePattern: 'nightly',
        executionMode: 'manual',
      });
    });
  });

  it('shows criteria and execution metadata for saved policies', async () => {
    mockList.mockResolvedValue({
      data: [
        {
          id: 'policy-1',
          projectId: 14,
          scheduleId: 'schedule-1',
          name: 'Archive completed runs',
          cronExpression: '0 1 * * *',
          timezone: 'UTC',
          isEnabled: true,
          olderThanDays: 30,
          statusMode: 'in',
          statuses: ['completed'],
          nameMode: 'matches',
          namePattern: 'nightly',
          executionMode: 'automated',
          executionCount: 4,
          lastRunAt: '2026-06-14T03:00:00.000Z',
          nextRunAt: '2026-06-16T03:00:00.000Z',
          lastErrorAt: null,
          lastErrorMessage: null,
          lastExecution: {
            id: 'execution-1',
            scheduleId: 'schedule-1',
            status: 'completed',
            startedAt: '2026-06-14T03:00:00.000Z',
            finishedAt: '2026-06-14T03:01:00.000Z',
            result: {
              matchedCount: 4,
              deletedCount: 4,
              skippedCount: 0,
              policyId: 'policy-1',
              projectId: 14,
            },
            error: null,
            createdAt: '2026-06-14T03:00:00.000Z',
            updatedAt: '2026-06-14T03:01:00.000Z',
          },
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-14T03:01:00.000Z',
        },
      ],
    });
    mockExecutions.mockResolvedValue({
      data: [
        {
          id: 'execution-1',
          scheduleId: 'schedule-1',
          status: 'completed',
          startedAt: '2026-06-14T03:00:00.000Z',
          finishedAt: '2026-06-14T03:01:00.000Z',
          result: {
            matchedCount: 4,
            deletedCount: 4,
            skippedCount: 0,
            policyId: 'policy-1',
            projectId: 14,
          },
          error: null,
          createdAt: '2026-06-14T03:00:00.000Z',
          updatedAt: '2026-06-14T03:01:00.000Z',
        },
      ],
    });

    render(<ProjectArchivalSettings projectId={14} />);

    expect(await screen.findByText('Archive completed runs')).toBeTruthy();
    expect(screen.getByText('Older than 30 days')).toBeTruthy();
    expect(screen.getByText('Status in: completed')).toBeTruthy();
    expect(screen.getByText('Name matches: nightly')).toBeTruthy();
    expect(screen.getByText('Execution mode: automated')).toBeTruthy();
    expect(screen.getByText('Deleted 4 of 4 matched')).toBeTruthy();
  });
});
