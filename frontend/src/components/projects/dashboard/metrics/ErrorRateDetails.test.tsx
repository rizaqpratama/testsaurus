import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ErrorRateContributors, ErrorRateRuns } from '@testsaurus/shared';
import ErrorRateDetails from './ErrorRateDetails';
import { projectsApi } from '@/lib/api/projects';
import { ApiError } from '@/lib/api/client';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

vi.mock('./BuildExclusionsPanel', () => ({ default: ({ children }: any) => children?.({ canManage: false, renderBuildAction: () => null }) }));
vi.mock('@/lib/api/projects', () => ({ projectsApi: {
  getErrorRateRuns: vi.fn(), getErrorRateContributors: vi.fn(),
} }));

const snapshot = {
  snapshotId: 146, calculatedAt: '2026-11-03T03:54:28.367Z',
  selectedRunCount: 3, contributingRunCount: 2,
  executedCount: 528, failedCount: 23, errorCount: 74, failureRate: 18.3712,
};
const summary: ErrorRateRuns = {
  snapshot, buildCount: 8,
  evidence: { executedCount: 528, failedCount: 23, errorCount: 74, contributingRunCount: 2, complete: true },
  runs: [
    { testRunId: 4, testRunName: 'Daily', buildCount: 6, executedCount: 401, failedCount: 7, errorCount: 0, failureRate: 7 / 401 * 100 },
    { testRunId: 8, testRunName: 'Weekly', buildCount: 2, executedCount: 127, failedCount: 16, errorCount: 74, failureRate: 90 / 127 * 100 },
  ],
};
function contributors(run = 4, index = 8): ErrorRateContributors {
  return {
    snapshot, evidence: summary.evidence,
    pagination: { page: 1, limit: 20, total: 1, pages: 1 },
    rows: [{ id: index, testRunId: run, testRunName: run === 4 ? 'Daily' : 'Weekly',
      executionId: index, executionIndex: index, finishedAt: '2026-11-01T21:08:49.313Z',
      executedCount: 67, failedCount: 0, errorCount: 0, failureRate: 0,
      navigation: { available: true, externalUrl: 'https://github.com/org/repo/actions/runs/8' },
    }],
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(projectsApi.getErrorRateRuns).mockResolvedValue({ data: summary } as any);
  vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({ data: contributors() } as any);
});
afterEach(cleanup);

describe('Error Rate detail page', () => {
  it('shows saved overall and complete run summaries, with builds expanded beneath the selected run', async () => {
    render(<ErrorRateDetails projectId={1} snapshotId={146} runId={4} />);
    await screen.findByRole('link', { name: /^Build #8/ });
    const totals = screen.getByRole('region', { name: 'Calculation summary' });
    expect(within(totals).getByText('18.37%').getAttribute('title')).toBe('18.3712%');
    expect(within(totals).getByText('8')).toBeTruthy();
    const runs = screen.getByRole('region', { name: 'Error rate by test run' });
    expect(within(runs).getByText('1.75%')).toBeTruthy();
    expect(within(runs).getByText('70.87%')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Daily' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('button', { name: 'Weekly' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('combobox')).toBeNull();
    const buildLink = screen.getByRole('link', { name: /^Build #8/ });
    expect(buildLink.getAttribute('href')).toBe('/projects/1/test-runs/4?build=8');
    expect(buildLink.getAttribute('target')).toBe('_blank');
    expect(buildLink.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByText(/selected test run\(s\) contributed no builds/)).toBeTruthy();
    expect(projectsApi.getErrorRateContributors).toHaveBeenCalledWith(1, 146, 1, expect.any(AbortSignal), 4);
  });

  it('starts collapsed, expands a run from its name, and supports collapsing it again', async () => {
    const view = render(<ErrorRateDetails projectId={1} snapshotId={146} />);
    const daily = await screen.findByRole('button', { name: 'Daily' });
    expect(daily.getAttribute('aria-expanded')).toBe('false');
    expect(projectsApi.getErrorRateContributors).not.toHaveBeenCalled();
    fireEvent.click(daily);
    expect(push).toHaveBeenCalledWith('/projects/1/dashboard/error-rate/146?run=4&page=1', { scroll: false });
    view.rerender(<ErrorRateDetails projectId={1} snapshotId={146} runId={4} />);
    const build = await screen.findByRole('link', { name: /^Build #8/ });
    const runRow = screen.getByRole('button', { name: 'Daily' }).closest('tr')!;
    expect(runRow.closest('table')).toBe(build.closest('table'));
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }));
    expect(push).toHaveBeenLastCalledWith('/projects/1/dashboard/error-rate/146', { scroll: false });
    view.rerender(<ErrorRateDetails projectId={1} snapshotId={146} />);
    expect(screen.queryByRole('link', { name: /^Build #8/ })).toBeNull();
  });

  it('restores run/page from URL props and keeps pagination inside that run', async () => {
    vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({ data: {
      ...contributors(8), pagination: { page: 2, limit: 20, total: 25, pages: 2 },
    } } as any);
    render(<ErrorRateDetails projectId={1} snapshotId={146} runId={8} page={2} />);
    await screen.findByText('Page 2 of 2');
    expect(projectsApi.getErrorRateContributors).toHaveBeenCalledWith(1, 146, 2, expect.any(AbortSignal), 8);
    expect(screen.getByRole('link', { name: 'Previous' }).getAttribute('href')).toBe('/projects/1/dashboard/error-rate/146?run=8&page=1');
    expect(screen.queryByRole('link', { name: 'Next' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }));
    expect(push).toHaveBeenCalledWith('/projects/1/dashboard/error-rate/146?run=4&page=1', { scroll: false });
  });

  it('ignores delayed responses from a previously selected run', async () => {
    let finishDaily!: (value: any) => void;
    vi.mocked(projectsApi.getErrorRateContributors).mockReturnValueOnce(new Promise((resolve) => { finishDaily = resolve; }));
    vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValueOnce({ data: contributors(8, 2) } as any);
    const view = render(<ErrorRateDetails projectId={1} snapshotId={146} runId={4} />);
    await waitFor(() => expect(projectsApi.getErrorRateContributors).toHaveBeenCalledTimes(1));
    view.rerender(<ErrorRateDetails projectId={1} snapshotId={146} runId={8} />);
    await screen.findByRole('link', { name: /^Build #2/ });
    await act(async () => finishDaily({ data: contributors(4, 8) }));
    expect(screen.queryByRole('link', { name: /^Build #8/ })).toBeNull();
    expect(screen.getByRole('link', { name: /^Build #2/ }).getAttribute('href')).toBe('/projects/1/test-runs/8?build=2');
  });

  it('preserves saved rows after live deletion and labels incomplete evidence', async () => {
    vi.mocked(projectsApi.getErrorRateRuns).mockResolvedValue({ data: { ...summary, evidence: { ...summary.evidence, complete: false } } } as any);
    const data = contributors();
    data.rows[0].navigation = { available: false, externalUrl: null };
    vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({ data } as any);
    render(<ErrorRateDetails projectId={1} snapshotId={146} runId={4} />);
    await screen.findByText('Live build unavailable');
    expect(screen.getByText('Saved contributor evidence is incomplete')).toBeTruthy();
    expect(screen.getByText('Available saved builds')).toBeTruthy();
    expect(screen.getByText('18.37%')).toBeTruthy();
    expect(screen.queryByRole('link', { name: /^Build #8/ })).toBeNull();
  });

  it('does not substitute a run when the requested run is absent from the saved calculation', async () => {
    render(<ErrorRateDetails projectId={1} snapshotId={146} runId={99} />);
    await screen.findByText('Test run unavailable in this calculation');
    expect(projectsApi.getErrorRateContributors).not.toHaveBeenCalled();
  });

  it.each([403, 404])('shows a useful %s state with a dashboard fallback', async (status) => {
    vi.mocked(projectsApi.getErrorRateRuns).mockRejectedValue(new ApiError(status, 'Unavailable'));
    render(<ErrorRateDetails projectId={1} snapshotId={146} />);
    await screen.findByRole('alert');
    expect(screen.getByRole('link', { name: 'Back to dashboard' }).getAttribute('href')).toBe('/projects/1/dashboard');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('retries a failed summary read', async () => {
    vi.mocked(projectsApi.getErrorRateRuns).mockRejectedValueOnce(new Error('Network unavailable'));
    render(<ErrorRateDetails projectId={1} snapshotId={146} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await screen.findByText('18.37%');
    expect(projectsApi.getErrorRateRuns).toHaveBeenCalledTimes(2);
  });

  it('keeps no-eligible-results calculations unavailable instead of showing zero', async () => {
    vi.mocked(projectsApi.getErrorRateRuns).mockResolvedValue({ data: {
      snapshot: { ...snapshot, contributingRunCount: 0, executedCount: 0, failedCount: 0, errorCount: 0, failureRate: null },
      runs: [], buildCount: 0, evidence: { executedCount: 0, failedCount: 0, errorCount: 0, contributingRunCount: 0, complete: true },
    } } as any);
    render(<ErrorRateDetails projectId={1} snapshotId={146} />);
    await screen.findByText('No saved builds');
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.queryByText('0.00%')).toBeNull();
    expect(projectsApi.getErrorRateContributors).not.toHaveBeenCalled();
  });
});
