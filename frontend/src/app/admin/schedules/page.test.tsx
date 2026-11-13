import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import AdminSchedulesPage from './page';

const {
  mockReplace,
  mockUseAppStore,
  mockList,
  mockExecutions,
  mockTrigger,
  mockUpdate,
  mockRemove,
} = vi.hoisted(() => ({
  mockReplace: vi.fn(),
  mockUseAppStore: vi.fn(),
  mockList: vi.fn(),
  mockExecutions: vi.fn(),
  mockTrigger: vi.fn(),
  mockUpdate: vi.fn(),
  mockRemove: vi.fn(),
}));

vi.mock('next/navigation', () => {
  const router = { replace: mockReplace };
  return { useRouter: () => router };
});

vi.mock('@/store', () => ({
  useAppStore: () => mockUseAppStore(),
}));

vi.mock('@/lib/api/schedules', () => ({
  schedulesApi: {
    list: (...args: any[]) => mockList(...args),
    executions: (...args: any[]) => mockExecutions(...args),
    trigger: (...args: any[]) => mockTrigger(...args),
    update: (...args: any[]) => mockUpdate(...args),
    remove: (...args: any[]) => mockRemove(...args),
  },
}));

vi.mock('@/components/ui/Button', () => ({
  default: ({ children, onClick, disabled, type = 'button' }: any) => (
    <button type={type} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
}));

vi.mock('@/components/ui/Spinner', () => ({
  default: () => <span>Loading...</span>,
}));

vi.mock('@/components/ui/ConfirmDialog', () => ({
  default: ({ open, title, confirmLabel = 'Confirm', onConfirm, onCancel }: any) =>
    open ? (
      <div role="dialog" aria-modal="true">
        <h2>{title}</h2>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onConfirm}>{confirmLabel}</button>
      </div>
    ) : null,
}));

vi.mock('@/components/ui/Input', () => ({
  default: ({ label, value, onChange, type }: any) => (
    <label>
      {label}
      <input aria-label={label} type={type} value={value ?? ''} onChange={onChange} />
    </label>
  ),
}));

vi.mock('@/components/ui/Select', () => ({
  default: ({ label, value, onChange, children }: any) => (
    <label>
      {label}
      <select value={value} onChange={onChange}>
        {children}
      </select>
    </label>
  ),
}));

vi.mock('@/components/scheduler/CronHelp', () => ({
  default: () => <div>Cron help</div>,
}));

const schedule = {
  id: 'sch_1',
  name: 'Nightly Sync',
  jobType: 'test_run_sync',
  payload: null,
  cronExpression: '0 0 * * *',
  timezone: 'UTC',
  isEnabled: true,
  projectId: 7,
  lastRunAt: '2026-05-15T00:00:00.000Z',
  nextRunAt: '2026-05-16T00:00:00.000Z',
  lastErrorAt: null,
  lastErrorMessage: null,
  executionCount: 3,
  createdAt: '2026-05-10T00:00:00.000Z',
  updatedAt: '2026-05-15T00:00:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: true } });
  mockList.mockResolvedValue({ data: [schedule] });
  mockExecutions.mockResolvedValue({
    data: [
      {
        id: 'exec_1',
        scheduleId: 'sch_1',
        status: 'completed',
        startedAt: '2026-05-15T00:00:00.000Z',
        finishedAt: '2026-05-15T00:05:00.000Z',
        result: null,
        error: null,
        createdAt: '2026-05-15T00:00:00.000Z',
        updatedAt: '2026-05-15T00:05:00.000Z',
      },
    ],
  });
  mockTrigger.mockResolvedValue({});
  mockUpdate.mockResolvedValue({});
  mockRemove.mockResolvedValue({});
});

afterEach(() => {
  cleanup();
});

describe('AdminSchedulesPage', () => {
  it('redirects non-super-admin users', async () => {
    mockUseAppStore.mockReturnValue({ userReady: true, currentUser: { isSuperAdmin: false } });
    render(<AdminSchedulesPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  });

  it('loads and renders schedules', async () => {
    render(<AdminSchedulesPage />);
    expect(await screen.findByText('Nightly Sync')).toBeTruthy();
    expect(mockList).toHaveBeenCalled();
    expect(mockExecutions).toHaveBeenCalledWith('sch_1');
  });

  it('refreshes schedules when clicking refresh', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThan(1));
  });

  it('triggers schedule run', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');
    fireEvent.click(screen.getByRole('button', { name: 'Trigger' }));
    await waitFor(() => expect(mockTrigger).toHaveBeenCalledWith('sch_1'));
  });

  it('toggles schedule enabled status', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');
    fireEvent.click(screen.getByRole('button', { name: 'Disable' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('sch_1', { isEnabled: false }));
  });

  it('deletes schedule after confirmation', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockRemove).toHaveBeenCalledWith('sch_1'));
  });

  it('expands history and shows executions', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(await screen.findByText('Recent Executions')).toBeTruthy();
    expect(screen.getByText('completed')).toBeTruthy();
  });

  it('opens and closes edit panel', async () => {
    render(<AdminSchedulesPage />);
    await screen.findByText('Nightly Sync');
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(await screen.findByText('Edit Schedule')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Edit Schedule')).toBeNull());
  });

  it('shows and saves inactivity days for the automation health check job', async () => {
    const healthSchedule = {
      ...schedule,
      id: 'sch_health',
      name: 'Test case automation health check',
      jobType: 'test-case-automation-health-check',
      projectId: null,
      payload: { inactivityDays: 14 },
    };
    mockList.mockResolvedValue({ data: [healthSchedule] });
    mockExecutions.mockResolvedValue({ data: [] });

    render(<AdminSchedulesPage />);
    expect(await screen.findByText('Inactivity days: 14')).toBeTruthy();

    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(await screen.findByText('Edit Schedule')).toBeTruthy();
    const inactivityInput = screen.getByLabelText('Inactivity days');
    fireEvent.change(inactivityInput, { target: { value: '7' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save Changes' }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith('sch_health', {
        name: 'Test case automation health check',
        cronExpression: '0 0 * * *',
        timezone: 'UTC',
        isEnabled: true,
        payload: { inactivityDays: 7 },
      }),
    );
    await waitFor(() => expect(screen.queryByText('Loading schedules…')).toBeNull());
  });

  it('edits the hung build timeout and rejects invalid values', async () => {
    mockList.mockResolvedValue({ data: [{ ...schedule, name: 'Nightly hung build cleanup',
      jobType: 'hung-build-cleanup', projectId: null, payload: { maxAgeHours: 24 } }] });
    mockExecutions.mockResolvedValue({ data: [] });
    render(<AdminSchedulesPage />);
    expect(await screen.findByText('Build timeout: 24 hours')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const input = screen.getByLabelText('Build timeout hours');
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('maxAgeHours must be a whole number between 1 and 8760')).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '48' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('sch_1', expect.objectContaining({
      payload: { maxAgeHours: 48 },
    })));
    await waitFor(() => expect(screen.queryByText('Loading schedules…')).toBeNull());
  });

  it('edits the GitHub build reconcile grace period and rejects invalid values', async () => {
    mockList.mockResolvedValue({ data: [{ ...schedule, name: 'GitHub build reconcile',
      jobType: 'github-build-reconcile', projectId: null, payload: { graceMinutes: 5 } }] });
    mockExecutions.mockResolvedValue({ data: [] });
    render(<AdminSchedulesPage />);
    expect(await screen.findByText('Grace period: 5 minutes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const input = screen.getByLabelText('Grace period minutes');
    fireEvent.change(input, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByText('graceMinutes must be a whole number between 1 and 1440')).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledWith('sch_1', expect.objectContaining({
      payload: { graceMinutes: 15 },
    })));
    await waitFor(() => expect(screen.queryByText('Loading schedules…')).toBeNull());
  });

});
