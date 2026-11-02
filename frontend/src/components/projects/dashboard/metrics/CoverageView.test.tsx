import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type {
  DashboardWidget,
  TestCoverageHistory,
  TestCoverageSnapshot,
} from '@testsaurus/shared';
import CoverageView, { coverageRows } from './CoverageView';

vi.mock('@/lib/api/dashboards', () => ({ dashboardsApi: { data: vi.fn() } }));
afterEach(cleanup);

const counts = {
  auto: 2,
  manual: 1,
  modified: 0,
  stale: 0,
  skipped: 0,
  other: 0,
  unknown: 0,
};
const snapshot = (
  day: string,
  value: number | null = 66.6667,
): TestCoverageSnapshot => ({
  snapshotId: Number(day.slice(-2)),
  projectId: 1,
  captureDate: `2026-10-${day}`,
  calculatedAt: `2026-10-${day}T01:00:00.000Z`,
  definitionVersion: 2,
  source: 'test_cases',
  eligibleCount: value === null ? 0 : 3,
  autoCount: value === null ? 0 : 2,
  categoryCounts: value === null ? { ...counts, auto: 0, manual: 0 } : counts,
  coveragePercent: value,
  availability: value === null ? 'no_eligible_cases' : 'ready',
  complete: true,
});
const history = (
  points: TestCoverageSnapshot[] = [snapshot('01'), snapshot('03', null)],
): TestCoverageHistory => ({
  period: { from: '2026-10-01T00:00:00.000Z', to: '2026-10-04T00:00:00.000Z' },
  points,
  latest: points[points.length - 1] ?? null,
  metadata: {
    oldestCapturedAt: '2026-10-01T01:00:00.000Z',
    newestCapturedAt: '2026-10-03T01:00:00.000Z',
    missingDays: ['2026-10-02'],
    partialHistory: false,
  },
});
const widget = (viewKey: DashboardWidget['viewKey']): DashboardWidget => ({
  id: 'widget-1',
  metricKey: 'test_coverage',
  metricVersion: 1,
  metricConfig: { period: { kind: 'last_days', days: 30 } },
  viewKey,
  viewVersion: 1,
  viewConfig: {},
  title: 'Test Coverage',
  hidden: false,
  layouts: {
    desktop: { x: 0, y: 0, w: 6, h: 4 },
    tablet: { x: 0, y: 0, w: 6, h: 4 },
    mobile: { x: 0, y: 0, w: 1, h: 4 },
  },
});

describe('Saved Test Coverage views', () => {
  it.each(['number', 'pie', 'donut', 'line', 'bar', 'table'] as const)(
    'reconciles the corrected 1/4 eligible population in the %s view',
    (view) => {
      const point: TestCoverageSnapshot = {
        ...snapshot('01', 25), eligibleCount: 4, autoCount: 1,
        categoryCounts: { auto: 1, manual: 1, modified: 1, stale: 1, skipped: 0, other: 0, unknown: 0 },
      };
      render(<CoverageView projectId={1} widget={widget(view)} history={history([point])} />);
      if (view === 'number') {
        expect(screen.getByText('25.0%')).toBeTruthy();
        expect(screen.getByText('1 of 4 eligible test cases automated')).toBeTruthy();
      } else if (view === 'pie' || view === 'donut') {
        const chart = screen.getByRole('img', { name: /Auto: 1 of 4 eligible test cases/ });
        expect([...chart.querySelectorAll('title')].map(t => t.textContent))
          .toEqual(['Auto: 1 (25.0%)', 'Manual: 1 (25.0%)', 'Modified: 1 (25.0%)', 'Stale: 1 (25.0%)']);
      } else if (view === 'line' || view === 'bar') {
        expect(screen.getByRole('img', { name: '2026-10-01: 25% (1/4)' })).toBeTruthy();
      } else {
        expect(screen.getByText('25.0%')).toBeTruthy();
        expect(screen.getByText('1 / 4')).toBeTruthy();
        expect(screen.getAllByRole('cell').map(cell => cell.textContent).slice(4))
          .toEqual(['1', '1', '1', '1', '0', '0', '0']);
      }
      expect(screen.queryByText(/remain in the denominator/)).toBeNull();
    },
  );

  it('uses the latest in-period null snapshot, not an older percentage', () => {
    render(
      <CoverageView
        projectId={1}
        widget={widget('number')}
        history={history()}
      />,
    );
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.queryByText('66.7%')).toBeNull();
    expect(
      screen.getByText('No eligible test cases.'),
    ).toBeTruthy();
  });
  it('does not substitute a live or out-of-period value when history is empty', () => {
    render(
      <CoverageView
        projectId={1}
        widget={widget('number')}
        history={history([])}
      />,
    );
    expect(
      screen.getByText('No saved coverage snapshot in this period.'),
    ).toBeTruthy();
    expect(screen.queryByText('0.0%')).toBeNull();
  });
  it('keeps missing days and empty populations as chart gaps', () => {
    expect(coverageRows(history()).map((point) => point.value)).toEqual([
      66.6667,
      null,
      null,
    ]);
    render(
      <CoverageView
        projectId={1}
        widget={widget('line')}
        history={history()}
      />,
    );
    expect(
      screen.getByRole('group', { name: /saved daily test coverage/ }),
    ).toBeTruthy();
    expect(screen.getByText('Test coverage (%)')).toBeTruthy();
    expect(screen.queryByText('Change viewing period')).toBeNull();
    expect(screen.queryByText('Saved coverage table and categories')).toBeNull();
  });
  it.each(['pie', 'donut'] as const)(
    'shows the %s diagram with a visible category legend',
    (view) => {
      render(
        <CoverageView
          projectId={1}
          widget={widget(view)}
          history={history([snapshot('01')])}
        />,
      );
      const chart = screen.getByRole('img', {
        name: new RegExp(`${view === 'pie' ? 'Pie' : 'Donut'} chart`),
      });
      expect(chart.querySelectorAll('title')).toHaveLength(2);
      expect(screen.getByText('Auto 2')).toBeTruthy();
      expect(screen.getByText('Manual 1')).toBeTruthy();
      expect(screen.queryByText('Category counts')).toBeNull();
      expect(screen.queryByText('Change viewing period')).toBeNull();
    },
  );
  it('explains why the pie has no data before the first daily capture', () => {
    render(
      <CoverageView
        projectId={1}
        widget={widget('pie')}
        history={history([])}
      />,
    );
    expect(
      screen.getByRole('img', {
        name: /Pie chart unavailable: No saved coverage snapshot/,
      }),
    ).toBeTruthy();
    expect(screen.getByText(/daily capture runs at 01:00 UTC/)).toBeTruthy();
  });
});
