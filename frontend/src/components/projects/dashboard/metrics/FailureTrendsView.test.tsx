import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DashboardWidget, FailureTrendSeries, RecurringFailureRanking } from '@testsaurus/shared';
import { FailureTrendView, RecurringFailuresView } from './FailureTrendsView';

const failureContributors = vi.fn();
const failureRanking = vi.fn();
vi.mock('@/lib/api/dashboards', () => ({ dashboardsApi: {
  failureContributors: (...args: unknown[]) => failureContributors(...args),
  failureRanking: (...args: unknown[]) => failureRanking(...args),
} }));
afterEach(() => { cleanup(); failureContributors.mockReset(); failureRanking.mockReset(); });
const period = { from: '2026-10-05T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' };
const widget = (metricKey: string, viewKey: DashboardWidget['viewKey']): DashboardWidget => ({
  id: 'widget', metricKey, metricVersion: 1, metricConfig: { period: { kind: 'custom', ...period } },
  viewKey, viewVersion: 1, viewConfig: { measure: 'failure_percentage' }, title: 'Failures', hidden: false,
  layouts: { desktop: { x: 0, y: 0, w: 6, h: 4 }, tablet: { x: 0, y: 0, w: 6, h: 4 }, mobile: { x: 0, y: 0, w: 1, h: 4 } },
});
const contributor = { itemId: 8, runId: 9, runName: 'Smoke', executionId: 10, executionIndex: 4, finishedAt: '2026-10-07T11:00:00.000Z', outcome: 'error' as const, testCaseId: 3, tcRefId: 'TC-3', title: 'Login', externalUrl: null };

describe('Failure Trends widgets', () => {
  it('shows no-data days and opens exact build evidence for a day', async () => {
    const series: FailureTrendSeries = { period, evaluatedAt: '2026-10-08T00:00:00.000Z', excludedAmbiguousCount: 0, days: [
      { day: '2026-10-06', passedCount: 0, failedCount: 0, errorCount: 0, qualifyingCount: 0, failureCount: 0, failurePercentage: null },
      { day: '2026-10-07', passedCount: 1, failedCount: 0, errorCount: 1, qualifyingCount: 2, failureCount: 1, failurePercentage: 50 },
    ] };
    failureContributors.mockResolvedValue({ data: { period, evaluatedAt: series.evaluatedAt, day: '2026-10-07', scenarioKey: null, page: 1, limit: 20, total: 1, rows: [contributor] } });
    render(<FailureTrendView projectId={2} widget={widget('failure_trend_over_time', 'table')} series={series} />);
    expect(screen.getByText('50.0% failure rate · 1 of 2 results')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show 1 days with no results' }));
    expect(screen.getByText('No data')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '2026-10-07' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Smoke build #4' })).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Smoke build #4' }).getAttribute('href')).toBe('/projects/2/test-runs/9?build=4');
    expect(failureContributors.mock.calls[0][1]).toMatchObject({ day: '2026-10-07', period });
  });

  it('labels current health separately from period ranking and opens scenario evidence', async () => {
    const ranking: RecurringFailureRanking = { period, evaluatedAt: '2026-10-08T00:00:00.000Z', sortBy: 'failure_count', page: 1, limit: 10, total: 1, excludedAmbiguousCount: 0, rows: [{
      key: '3:TC-3:normal', testCaseId: 3, tcRefId: 'TC-3', title: 'Login', sourceFingerprint: 'normal',
      passedCount: 2, failedCount: 8, errorCount: 2, qualifyingCount: 12, failureCount: 10,
      failurePercentage: 10 / 12 * 100, latestFailureAt: '2026-10-07T11:00:00.000Z', currentHealth: 'healthy',
    }] };
    failureContributors.mockResolvedValue({ data: { period, evaluatedAt: ranking.evaluatedAt, day: null, scenarioKey: ranking.rows[0].key, page: 1, limit: 20, total: 1, rows: [contributor] } });
    render(<RecurringFailuresView projectId={2} widget={widget('recurring_failure_ranking', 'table')} ranking={ranking} />);
    expect(screen.getByText('healthy')).toBeTruthy();
    expect(screen.getByText('83.3%')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    await waitFor(() => expect(screen.getByRole('link', { name: 'Smoke build #4' })).toBeTruthy());
    expect(failureContributors.mock.calls[0][1]).toMatchObject({ scenarioKey: ranking.rows[0].key });
  });
});
