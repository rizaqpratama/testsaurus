import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from '@testing-library/react';
import ErrorRateWidget from './ErrorRateWidget';
import ErrorRateContributorDialog from './ErrorRateContributors';
import { calculationRows, calculationSeries } from './error-rate-presentation';
import { projectsApi } from '@/lib/api/projects';
vi.mock('@/lib/api/projects', () => ({
  projectsApi: { getErrorRateContributors: vi.fn() },
}));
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
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({
    data: {
      snapshot: snapshot(),
      rows: [],
      pagination: { page: 1, limit: 20, total: 0, pages: 0 },
      evidence: { complete: true },
    },
  } as any);
});
afterEach(cleanup);
describe('Error Rate saved value views', () => {
  it.each(['number', 'table', 'line', 'bar'] as const)(
    'renders the corrected failed and partial execution snapshot in the %s view',
    async (view) => {
      const point = { ...snapshot(1, 20.3125), selectedRunCount: 3, contributingRunCount: 3,
        executedCount: 128, failedCount: 21, errorCount: 5 };
      const h = { ...history(point), points: [point], metadata: { ...history(point).metadata, missingDays: [] },
        current: { ...history(point).current, availability: 'ready', selectedRunCount: 3 } };
      vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({ data: {
        snapshot: point, rows: [{ id: 1, testRunId: 182, testRunName: 'Finished partial', executionId: 361,
          executionIndex: 361, finishedAt: point.calculatedAt, executedCount: 4, failedCount: 1, errorCount: 1,
          failureRate: 50, navigation: { available: true, externalUrl: null } }],
        pagination: { page: 1, limit: 20, total: 1, pages: 1 }, evidence: { complete: true },
      } } as any);
      render(<ErrorRateWidget projectId={7} history={h} view={view} />);
      if (view === 'number') {
        expect(screen.getByText('20.3%')).toBeTruthy();
        expect(screen.getByText('26 of 128 executed results failed or errored')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'View calculation #1' }));
        await screen.findByText(/Finished partial/);
        expect(screen.queryByText(/Saved contributor evidence is incomplete/)).toBeNull();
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
      await waitFor(() =>
        expect(projectsApi.getErrorRateContributors).toHaveBeenCalledWith(
          7,
          1,
          1,
          expect.any(AbortSignal),
        ),
      );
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
  it('retains saved contributors when live builds disappear and reports incomplete evidence', async () => {
    vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValue({
      data: {
        snapshot: snapshot(),
        rows: [
          {
            id: 1,
            testRunId: 4,
            testRunName: 'Deleted run',
            executionIndex: 2,
            finishedAt: '2026-10-01T00:00:00Z',
            executedCount: 10,
            failedCount: 2,
            errorCount: 1,
            failureRate: 30,
            navigation: { available: false, externalUrl: null },
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, pages: 1 },
        evidence: { complete: false },
      },
    } as any);
    render(
      <ErrorRateContributorDialog
        projectId={7}
        snapshotId={1}
        onClose={() => {}}
      />,
    );
    await screen.findByText(/Deleted run · Build #2 · Live build unavailable/);
    expect(
      screen.getByText(/Saved contributor evidence is incomplete/),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Deleted run/ })).toBeNull();
  });
  it('links the exact live build and ignores obsolete contributor responses', async () => {
    let resolve: any;
    vi.mocked(projectsApi.getErrorRateContributors).mockReturnValueOnce(
      new Promise((r) => (resolve = r)),
    );
    vi.mocked(projectsApi.getErrorRateContributors).mockResolvedValueOnce({
      data: {
        snapshot: snapshot(2),
        rows: [
          {
            id: 2,
            testRunId: 4,
            testRunName: 'Current run',
            executionIndex: 9,
            finishedAt: '2026-10-01T00:00:00Z',
            executedCount: 10,
            failedCount: 2,
            errorCount: 1,
            failureRate: 30,
            navigation: { available: true, externalUrl: null },
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, pages: 1 },
        evidence: { complete: true },
      },
    } as any);
    const view = render(
      <ErrorRateContributorDialog
        projectId={7}
        snapshotId={1}
        onClose={() => {}}
      />,
    );
    view.rerender(
      <ErrorRateContributorDialog
        projectId={7}
        snapshotId={2}
        onClose={() => {}}
      />,
    );
    const link = await screen.findByRole('link', {
      name: 'Current run · Build #9',
    });
    expect(link.getAttribute('href')).toBe('/projects/7/test-runs/4?build=9');
    resolve({
      data: {
        snapshot: snapshot(),
        rows: [],
        pagination: { page: 1, pages: 0 },
        evidence: { complete: true },
      },
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(
      screen.getByRole('link', { name: 'Current run · Build #9' }),
    ).toBeTruthy();
  });
});
