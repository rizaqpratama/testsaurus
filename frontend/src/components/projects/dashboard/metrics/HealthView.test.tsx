import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DashboardWidget, TestCaseHealthSummary } from '@testsaurus/shared';
import HealthView from './HealthView';

const healthScenarios = vi.fn();
vi.mock('@/lib/api/dashboards', () => ({ dashboardsApi: { healthScenarios: (...args: unknown[]) => healthScenarios(...args) } }));
afterEach(() => { cleanup(); healthScenarios.mockReset(); });

const summary: TestCaseHealthSummary = {
  definitionVersion: 1, evaluatedAt: '2026-10-08T12:00:00.000Z',
  config: { historyWindowSize: 8, recencyDays: 30 },
  counts: { healthy: 0, flaky: 1, failing: 0, unknown: 1 }, totalScenarios: 2,
};
const widget: DashboardWidget = {
  id: 'widget', metricKey: 'test_case_health_states', metricVersion: 1,
  metricConfig: { historyWindowSize: 8, recencyDays: 30 }, viewKey: 'bar', viewVersion: 1,
  viewConfig: {}, title: 'Test Case Health', hidden: false,
  layouts: { desktop: { x: 0, y: 0, w: 6, h: 4 }, tablet: { x: 0, y: 0, w: 6, h: 4 }, mobile: { x: 0, y: 0, w: 1, h: 4 } },
};

describe('Test Case Health widget', () => {
  it('shows scenario counts first and expands exact build links on demand', async () => {
    const evidence = Array.from({ length: 8 }, (_, index) => ({
      itemId: index + 1, runId: 9, runName: 'Smoke', executionId: index + 10,
      executionIndex: index + 1, finishedAt: '2026-10-08T11:00:00.000Z',
      outcome: index === 7 ? 'failed' : 'passed', externalUrl: null,
    }));
    healthScenarios.mockResolvedValue({ data: { summary, state: 'flaky', search: '', page: 1, limit: 20, total: 1, scenarios: [{
      key: '3', testCaseId: 3, tcRefId: 'TC-3', title: 'Login', state: 'flaky', reason: 'observed',
      passedCount: 7, sampleCount: 8, passRate: 87.5, latestOutcome: 'passed', lastExecutionAt: '2026-10-08T11:00:00.000Z', excludedCount: 2,
      evidence,
    }] } });
    render(<HealthView projectId={2} widget={widget} summary={summary} />);
    fireEvent.click(screen.getByRole('button', { name: 'Flaky: 1 scenarios. View details.' }));
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());
    expect(screen.getByText(/7\/8 passed · 1\/8 failed · 8\/8 observations/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Smoke #4/ })).toBeNull();
    expect(screen.queryByText(/2 skipped\/other results excluded/)).toBeNull();
    const expand = screen.getByRole('button', { name: 'Show runs for Login' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(expand);
    expect(screen.getByRole('button', { name: 'Hide runs for Login' }).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/2 skipped\/other results excluded/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Passed.*Smoke #4/ }).getAttribute('href')).toBe('/projects/2/test-runs/9?build=4');
    expect(screen.getByRole('link', { name: /Failed.*Smoke #8/ }).getAttribute('href')).toBe('/projects/2/test-runs/9?build=8');
    fireEvent.click(screen.getByRole('button', { name: 'Hide runs for Login' }));
    expect(screen.queryByRole('link', { name: /Smoke #4/ })).toBeNull();
  });
});
