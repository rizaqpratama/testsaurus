'use client';
import { useEffect, useState } from 'react';
import type {
  DashboardWidget,
  TestCoverageHistory,
  TestCoverageSnapshot,
  TestCoverageCategory,
} from '@testsaurus/shared';
import MetricSummary, { metricPeriod } from '../views/MetricSummary';
import Button from '@/components/ui/Button';
import {
  DataTable,
  NumberValue,
  NumericSeries,
  type SeriesPoint,
} from '../views/NumericViews';
import DistributionChart from '../views/DistributionChart';
import { chartLabelMode, type ChartLabelMode } from '../views/chart-labels';

const CATEGORY_LABELS: Record<TestCoverageCategory, string> = {
  auto: 'Auto',
  manual: 'Manual',
  modified: 'Modified',
  stale: 'Stale',
  skipped: 'Skipped',
  other: 'Other',
  unknown: 'Unknown category',
};
const CATEGORIES: TestCoverageCategory[] = [
  'auto',
  'manual',
  'modified',
  'stale',
  'skipped',
  'other',
  'unknown',
];
const CATEGORY_COLORS = [
  'var(--chart-2)',
  'var(--chart-4)',
  'var(--chart-3)',
  'var(--chart-1)',
  'var(--chart-5)',
  'var(--foreground)',
  'var(--muted-foreground)',
];

function categoryTable(snapshot: TestCoverageSnapshot) {
  return (
    <DataTable
      headers={['Category at capture', 'Test cases']}
      rows={CATEGORIES.map((category) => ({
        key: category,
        cells: [CATEGORY_LABELS[category], snapshot.categoryCounts[category]],
      }))}
    />
  );
}

function CategoryChart({
  snapshot,
  donut,
  labelMode,
}: {
  snapshot: TestCoverageSnapshot;
  donut: boolean;
  labelMode: ChartLabelMode;
}) {
  if (!snapshot.eligibleCount)
    return (
      <EmptyCategoryChart
        donut={donut}
        reason="No eligible test cases on this capture day."
      />
    );
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3">
      <DistributionChart
        segments={CATEGORIES.map((category, index) => ({ key: category, label: CATEGORY_LABELS[category], count: snapshot.categoryCounts[category], color: CATEGORY_COLORS[index] }))}
        donut={donut}
        labelMode={labelMode}
        centerLabel="test cases"
        ariaLabel={`${donut ? 'Donut' : 'Pie'} chart of saved automation categories. Auto: ${snapshot.autoCount} of ${snapshot.eligibleCount} eligible test cases.`}
      />
      <div
        className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-[var(--muted-foreground)]"
        aria-label="Coverage categories"
      >
        {CATEGORIES.map((category, index) =>
          snapshot.categoryCounts[category] ? (
            <span key={category} className="flex items-center gap-1">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: CATEGORY_COLORS[index] }}
                aria-hidden="true"
              />
              {CATEGORY_LABELS[category]} {snapshot.categoryCounts[category]}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

function EmptyCategoryChart({
  donut,
  reason,
}: {
  donut: boolean;
  reason: string;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col items-center gap-2" role="status">
      <svg
        viewBox="0 0 100 100"
        className="min-h-0 w-full flex-1"
        role="img"
        aria-label={`${donut ? 'Donut' : 'Pie'} chart unavailable: ${reason}`}
      >
        <circle
          cx="50"
          cy="50"
          r="25"
          fill="none"
          stroke="var(--border)"
          strokeWidth={donut ? 14 : 50}
        />
        <text
          x="50"
          y="53"
          textAnchor="middle"
          fontSize="9"
          fill="var(--foreground)"
        >
          No data
        </text>
      </svg>
      <p className="text-center text-xs text-[var(--muted-foreground)]">
        {reason}
      </p>
    </div>
  );
}

export function coverageRows(history: TestCoverageHistory): SeriesPoint[] {
  const rows: SeriesPoint[] = history.points.map((point) => ({
    at: point.calculatedAt,
    value: point.coveragePercent,
    count: point.autoCount,
    percentage: point.coveragePercent,
    label: `${point.captureDate}: ${point.coveragePercent === null ? 'no eligible test cases' : `${point.coveragePercent}%`} (${point.autoCount}/${point.eligibleCount})`,
  }));
  const start = new Date(history.period.from).getTime();
  for (const day of history.metadata.missingDays) {
    const at = Math.max(start, new Date(`${day}T00:00:00.000Z`).getTime());
    if (at < new Date(history.period.to).getTime())
      rows.push({
        at: new Date(at).toISOString(),
        value: null,
        label: `${day}: no saved snapshot`,
      });
  }
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

function CoverageWidget({
  history,
  view,
  labelMode,
}: {
  history: TestCoverageHistory;
  view: DashboardWidget['viewKey'];
  labelMode: ChartLabelMode;
}) {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [history]);
  const latest = history.latest;
  const table = (
    <>
      <DataTable
        headers={[
          'Capture day (UTC)',
          'Captured at',
          'Coverage',
          'Auto / eligible',
          'Auto',
          'Manual',
          'Modified',
          'Stale',
          'Skipped',
          'Other',
          'Unknown',
        ]}
        rows={history.points.slice((page - 1) * 20, page * 20).map((point) => ({
          key: point.snapshotId,
          cells: [
            point.captureDate,
            point.calculatedAt,
            point.coveragePercent === null
              ? 'No eligible test cases'
              : `${point.coveragePercent.toFixed(1)}%`,
            `${point.autoCount} / ${point.eligibleCount}`,
            ...CATEGORIES.map((category) => point.categoryCounts[category]),
          ],
        }))}
      />
      {history.points.length > 20 && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span className="text-xs">
            Page {page} of {Math.ceil(history.points.length / 20)}
          </span>
          <Button
            variant="outline"
            disabled={page >= Math.ceil(history.points.length / 20)}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <MetricSummary title="Test cases marked as automated" context={view === 'number' || view === 'pie' || view === 'donut' ? 'Automation coverage · not a test pass rate' : `${metricPeriod(history.period)} · automation coverage`} />
      {view === 'number' && (
        <div className="flex min-h-0 flex-1 flex-col items-center gap-1">
          <NumberValue value={latest?.coveragePercent ?? null} unit="%" />
          {latest && latest.eligibleCount > 0 && <p className="text-center text-sm tabular-nums">{latest.autoCount.toLocaleString()} of {latest.eligibleCount.toLocaleString()} eligible test cases automated</p>}
          <p
            className="text-center text-xs text-[var(--muted-foreground)]"
            title={
              latest
                ? `${latest.autoCount} of ${latest.eligibleCount} automated · Captured ${latest.calculatedAt}`
                : undefined
            }
          >
            {latest
              ? `Captured ${latest.captureDate} UTC`
              : 'No saved coverage snapshot in this period.'}
          </p>
          {latest && latest.coveragePercent === null && (
            <p
              role="status"
              className="text-center text-xs text-[var(--muted-foreground)]"
            >
              No eligible test cases.
            </p>
          )}
          {latest?.categoryCounts.unknown ? (
            <p
              role="status"
              className="text-center text-xs text-[var(--muted-foreground)]"
            >
              {latest.categoryCounts.unknown} unknown category.
            </p>
          ) : null}
        </div>
      )}
      {(view === 'pie' || view === 'donut') &&
        (latest ? (
          <CategoryChart snapshot={latest} donut={view === 'donut'} labelMode={labelMode} />
        ) : (
          <EmptyCategoryChart
            donut={view === 'donut'}
            reason="No saved coverage snapshot in this period. The daily capture runs at 01:00 UTC."
          />
        ))}
      {(view === 'line' || view === 'bar') &&
        (history.points.length ? (
          <>
            <NumericSeries
              points={coverageRows(history)}
              from={history.period.from}
              to={history.period.to}
              variant={view}
              unit="%"
              domain={[0, 100]}
              labelMode={labelMode}
              ariaLabel={`${view === 'line' ? 'Line' : 'Bar'} chart of saved daily test coverage. Missing snapshots and empty populations have gaps.`}
            />
            <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <span
                className="size-2 rounded-full bg-[var(--chart-5)]"
                aria-hidden="true"
              />
              Test coverage (%)
            </p>
          </>
        ) : (
          <p role="status">No saved coverage snapshots in this period.</p>
        ))}
      {view === 'table' &&
        (history.points.length ? (
          table
        ) : (
          <p role="status">No saved coverage snapshots in this period.</p>
        ))}
      {view === 'table' && history.metadata.missingDays.length > 0 && (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          {history.metadata.missingDays.length} UTC day(s) have no saved
          snapshot. Gaps are not 0% coverage.
        </p>
      )}
      {view === 'table' && history.metadata.partialHistory && (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          The selected period starts before the first saved coverage snapshot;
          earlier history is unavailable.
        </p>
      )}
      {view === 'table' && latest?.categoryCounts.unknown ? (
        <p role="status" className="text-xs">
          {latest.categoryCounts.unknown} eligible test case(s) have an unknown
          automation category. They remain in the denominator.
        </p>
      ) : null}
    </div>
  );
}

export default function CoverageView({
  widget,
  history,
}: {
  projectId: number;
  widget: DashboardWidget;
  history: TestCoverageHistory;
}) {
  return <CoverageWidget history={history} view={widget.viewKey} labelMode={chartLabelMode(widget)} />;
}
