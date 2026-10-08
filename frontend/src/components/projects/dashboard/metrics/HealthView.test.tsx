import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DashboardWidget, TestCaseHealthSummary } from '@testsaurus/shared';
import HealthView from './HealthView';

const healthScenarios = vi.fn();
vi.mock('@/lib/api/dashboards', () => ({ dashboardsApi: { healthScenarios: (...args: unknown[]) => healthScenarios(...args) } }));
afterEach(() => { cleanup(); healthScenarios.mockReset(); });

const summary: TestCaseHealthSummary = {
  definitionVersion: 1, evaluatedAt: '2026-10-08T12:00:00.000Z',
  config: { historyWindowSize: 10, recencyDays: 30 },
  counts: { healthy: 1, flaky: 0, failing: 0, unknown: 1 }, totalScenarios: 2,
};
const widget: DashboardWidget = {
  id: 'widget', metricKey: 'test_case_health_states', metricVersion: 1,
  metricConfig: { historyWindowSize: 10, recencyDays: 30 }, viewKey: 'bar', viewVersion: 1,
  viewConfig: {}, title: 'Test Case Health', hidden: false,
  layouts: { desktop: { x: 0, y: 0, w: 6, h: 4 }, tablet: { x: 0, y: 0, w: 6, h: 4 }, mobile: { x: 0, y: 0, w: 1, h: 4 } },
};

describe('Test Case Health widget', () => {
  it('opens a state and links each result to its exact build', async () => {
    healthScenarios.mockResolvedValue({ data: { summary, state: 'healthy', search: '', page: 1, limit: 20, total: 1, scenarios: [{
      key: '3', testCaseId: 3, tcRefId: 'TC-3', title: 'Login', state: 'healthy', reason: 'observed',
      passedCount: 1, sampleCount: 1, passRate: 100, latestOutcome: 'passed', lastExecutionAt: '2026-10-08T11:00:00.000Z', excludedCount: 2,
      evidence: [{ itemId: 8, runId: 9, runName: 'Smoke', executionId: 10, executionIndex: 4, finishedAt: '2026-10-08T11:00:00.000Z', outcome: 'passed', externalUrl: null }],
    }] } });
    render(<HealthView projectId={2} widget={widget} summary={summary} />);
    fireEvent.click(screen.getByRole('button', { name: 'Healthy: 1 scenarios. View details.' }));
    await waitFor(() => expect(screen.getByText('Login')).toBeTruthy());
    expect(screen.getByText(/1\/10 observations/)).toBeTruthy();
    expect(screen.getByText(/2 skipped\/other results excluded/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Passed.*Smoke #4/ }).getAttribute('href')).toBe('/projects/2/test-runs/9?build=4');
  });
});
