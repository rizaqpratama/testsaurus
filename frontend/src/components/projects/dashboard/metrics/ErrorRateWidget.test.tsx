import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
} from '@testing-library/react';
import ErrorRateWidget from './ErrorRateWidget';
import { calculationRows, calculationSeries } from './error-rate-presentation';
import { BEFORE_APP_NAVIGATION } from '@/lib/navigation-guard';
const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const snapshot = (id = 1, value: number | null = 30) => ({
  snapshotId: id,
  calculatedAt: `2026-10-0${id}T00:10:00.000Z`,
  selectedRunCount: 4,
  contributingRunCount: 1,
  executedCount: 10,
  failedCount: 2,
  errorCount: 1,
  failureRate: value,
});
const history = (latest: any = snapshot(3, null)) =>
  ({
    period: {
      from: '2026-10-01T00:00:00.000Z',
      to: '2026-10-04T00:00:00.000Z',
    },
    points: [snapshot(), latest],
    latest,
    latestOverall: latest,
    metadata: {
      retentionDays: 396,
      oldestRetainedAt: '2026-10-01T00:10:00Z',
      newestRetainedAt: latest.calculatedAt,
      partialHistory: false,
      missingDays: ['2026-10-02'],
    },
    current: {
      availability: 'not_configured',
      selectedRunCount: 0,
      calculatedAt: null,
      selectionsChangedAt: null,
    },
  }) as any;
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);
describe('Error Rate saved value views', () => {
  it('lets an unsaved dashboard veto navigation from a chart point', () => {
    const prevent = (event: Event) => event.preventDefault();
    window.addEventListener(BEFORE_APP_NAVIGATION, prevent);
    try {
      render(<ErrorRateWidget projectId={7} history={history()} view="line" />);
      fireEvent.click(screen.getByRole('button', { name: /Calculation #1, 2026-10-01/ }));
      expect(push).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener(BEFORE_APP_NAVIGATION, prevent);
    }
  });
  it.each(['number', 'table', 'line', 'bar'] as const)(
    'renders the corrected failed and partial execution snapshot in the %s view',
    async (view) => {
      const point = { ...snapshot(1, 20.3125), selectedRunCount: 3, contributingRunCount: 3,
        executedCount: 128, failedCount: 21, errorCount: 5 };
      const h = { ...history(point), points: [point], metadata: { ...history(point).metadata, missingDays: [] },
        current: { ...history(point).current, availability: 'ready', selectedRunCount: 3 } };
      render(<ErrorRateWidget projectId={7} history={h} view={view} />);
      if (view === 'number') {
        expect(screen.getByText('20.3%')).toBeTruthy();
        expect(screen.getByText('26 of 128 executed results failed or errored')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'View calculation #1' }));
        expect(push).toHaveBeenCalledWith('/projects/7/dashboard/error-rate/1');
        expect(screen.getByRole('link', { name: /View breakdown/ }).getAttribute('href')).toBe('/projects/7/dashboard/error-rate/1');
      } else if (view === 'table') {
        expect(screen.getByText('20.3125%')).toBeTruthy();
        expect(screen.getByText('128')).toBeTruthy();
        expect(screen.getByText('3 / 3')).toBeTruthy();
      } else {
        expect(calculationSeries(h)[0]).toMatchObject({ value: 20.3125, count: 26 });
        expect(screen.getByRole('button', { name: /Calculation #1/ })).toBeTruthy();
      }
      expect(screen.queryByText('No eligible results in this calculation.')).toBeNull();
    },
  );

  it('shows the latest overall calculation even when the selected period is empty', () => {
    const h = history();
    h.points = [];
    h.latest = null;
    h.latestOverall = {
      ...snapshot(6, 42),
      calculatedAt: '2026-10-06T00:10:00.000Z',
    };
    render(<ErrorRateWidget projectId={7} history={h} view="number" />);
    expect(screen.getByText('42.0%')).toBeTruthy();
    expect(
      screen.getByText('Updated 2026-10-06 UTC'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View calculation #6' })).toBeTruthy();
    expect(screen.queryByText(/Calculation period:/)).toBeNull();
  });

  it('shows latest overall null and timestamp without older substitution', () => {
    render(<ErrorRateWidget projectId={7} history={history()} view="number" />);
    expect(screen.getByText('Unavailable')).toBeTruthy();
    expect(screen.queryByText('30.0%')).toBeNull();
    expect(
      screen.getByText('Updated 2026-10-03 UTC'),
    ).toBeTruthy();
    expect(
      screen.getByText('No eligible results in this calculation.'),
    ).toBeTruthy();
  });
  it('represents missing days and null points as gaps, retaining multiple calculations on one day', () => {
    const h = history();
    h.points.splice(1, 0, {
      ...snapshot(2, 42),
      calculatedAt: '2026-10-01T01:00:00Z',
    });
    expect(calculationRows(h)).toHaveLength(4);
    expect(calculationSeries(h).map((p) => p.value)).toEqual([
      30,
      42,
      null,
      null,
    ]);
    expect(calculationSeries(h)[2].id).toBeUndefined();
  });
  it.each(['line', 'bar'] as const)(
    'shows a simple %s chart and supports saved-point drill-down',
    async (view) => {
      render(
        <ErrorRateWidget
          projectId={7}
          history={history(snapshot(3, 40))}
          view={view}
        />,
      );
      expect(
        screen.getByRole('group', {
          name: new RegExp(`${view === 'line' ? 'Line' : 'Bar'} chart`),
        }),
      ).toBeTruthy();
      expect(screen.getByText('Error rate (%)')).toBeTruthy();
      expect(screen.queryByText('Calculation table and evidence')).toBeNull();
      expect(screen.queryByText('Change viewing period')).toBeNull();
      fireEvent.click(
        screen.getByRole('button', { name: /Calculation #1, 2026-10-01/ }),
      );
      expect(push).toHaveBeenCalledWith('/projects/7/dashboard/error-rate/1');
    },
  );
  it('shows unavailable when there are no saved calculations and hides period warnings', () => {
    const h = history();
    h.points = [];
    h.latest = null;
    h.latestOverall = null;
    h.metadata.partialHistory = true;
    render(<ErrorRateWidget projectId={7} history={h} view="number" />);
    expect(screen.getByText('No saved calculation yet.')).toBeTruthy();
    expect(screen.queryByText(/Older history may have expired/)).toBeNull();
    expect(screen.queryByText('0.0%')).toBeNull();
  });
  it('links table evidence to the exact historical calculation', () => {
    render(<ErrorRateWidget projectId={7} history={history()} view="table" />);
    expect(screen.getByRole('link', { name: 'Calculation #1' }).getAttribute('href')).toBe('/projects/7/dashboard/error-rate/1');
    expect(screen.getByRole('link', { name: 'Calculation #3' }).getAttribute('href')).toBe('/projects/7/dashboard/error-rate/3');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
