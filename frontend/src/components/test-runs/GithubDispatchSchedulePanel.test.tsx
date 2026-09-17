import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import GithubDispatchSchedulePanel, { GithubDispatchScheduleChip } from './GithubDispatchSchedulePanel';
import { ApiError } from '@/lib/api/client';

vi.mock('@/lib/useProjectScope', () => ({
  useHasScope: vi.fn(() => true),
}));

const mockGet = vi.fn();
const mockPut = vi.fn();

vi.mock('@/lib/api/test-runs', () => ({
  testRunsApi: {
    getGithubDispatchSchedule: (...args: unknown[]) => mockGet(...args),
    upsertGithubDispatchSchedule: (...args: unknown[]) => mockPut(...args),
    updateGithubDispatchSchedule: vi.fn(),
    deleteGithubDispatchSchedule: vi.fn(),
    triggerGithubDispatchSchedule: vi.fn(),
  },
}));

describe('GithubDispatchScheduleChip', () => {
  it('renders recurrence label', () => {
    render(
      <GithubDispatchScheduleChip
        schedule={{
          scheduleId: 's1',
          testRunId: 1,
          projectId: 1,
          actorUserId: 2,
          recurrence: { frequency: 'daily', time: '09:00', timezone: 'Asia/Jakarta' },
          cronExpression: '0 9 * * *',
          timezone: 'Asia/Jakarta',
          isEnabled: true,
          executionCount: 0,
          lastRunAt: null,
          nextRunAt: null,
          lastErrorAt: null,
          lastErrorMessage: null,
          lastExecution: null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }}
        onClick={() => undefined}
      />,
    );

    expect(screen.getByTestId('github-schedule-chip').textContent).toContain('Daily · 09:00 GMT +7, Asia Jakarta');
  });
});

describe('GithubDispatchSchedulePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGet.mockRejectedValue(new ApiError(404, 'Not found'));
  });

  afterEach(cleanup);

  it('shows create form when no schedule exists', async () => {
    render(
      <GithubDispatchSchedulePanel
        testRunId={42}
        expanded
        onExpandedChange={() => undefined}
      />,
    );

    await waitFor(() => expect(screen.getByText('Create schedule')).toBeTruthy());
    expect(screen.getByLabelText('Hour').textContent).toContain('09');
    expect(screen.getByLabelText('Minute').textContent).toContain('00');
    expect(screen.getByText('Minutes in 5-minute steps.')).toBeTruthy();
  });

  it('renders always-expanded page mode without collapse toggle', async () => {
    render(
      <GithubDispatchSchedulePanel
        testRunId={42}
        alwaysExpanded
      />,
    );

    await waitFor(() => expect(screen.getByText('Create schedule')).toBeTruthy());
    expect(screen.getByTestId('github-schedule-page-header')).toBeTruthy();
    expect(screen.queryByTestId('github-schedule-panel-toggle')).toBeNull();
  });
});
