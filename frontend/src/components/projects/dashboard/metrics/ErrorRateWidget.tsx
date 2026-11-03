'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { allowAppNavigation } from '@/lib/navigation-guard';
import type { ErrorRateHistory, WidgetViewKey } from '@testsaurus/shared';
import Button from '@/components/ui/Button';
import { NumberValue, NumericSeries, DataTable } from '../views/NumericViews';
import { calculationRows, calculationSeries, errorRateDetailsPath } from './error-rate-presentation';
import MetricSummary, { metricPeriod } from '../views/MetricSummary';
import type { ChartLabelMode } from '../views/chart-labels';
export default function ErrorRateWidget({
  projectId,
  history,
  view,
  labelMode = 'none',
}: {
  projectId: number;
  history: ErrorRateHistory;
  view: WidgetViewKey;
  labelMode?: ChartLabelMode;
}) {
  const router = useRouter();
  const viewCalculation = (id: number) => {
    const href = errorRateDetailsPath(projectId, id);
    if (allowAppNavigation(href)) router.push(href);
  };
  const [page, setPage] = useState(1);
  useEffect(() => {
    setPage(1);
  }, [history]);
  const latest = view === 'number' ? history.latestOverall : history.latest;
  let numberStatus: string | null = null;
  if (latest?.failureRate === null)
    numberStatus = 'No eligible results in this calculation.';
  else if (history.current.availability === 'stale')
    numberStatus = 'Calculation changes are pending or the daily refresh is overdue.';
  else if (history.current.availability === 'not_configured')
    numberStatus = 'No automated runs currently selected.';
  else if (history.current.availability === 'awaiting_refresh')
    numberStatus = 'Awaiting the first daily calculation.';
  else if (
    history.current.selectionsChangedAt &&
    latest &&
    new Date(history.current.selectionsChangedAt) > new Date(latest.calculatedAt)
  )
    numberStatus = 'Measurement settings changed after this calculation.';
  const rows = calculationRows(history);
  const totalPages = Math.ceil(rows.length / 20);
  const table = (
    <>
      <DataTable
        headers={[
          'Calculation (UTC)',
          'Error rate',
          'Failed',
          'Errored',
          'Executed',
          'Selected / contributing runs',
          'Evidence',
        ]}
        rows={rows.slice((page - 1) * 20, page * 20).map((row) => ({
          key: row.snapshot?.snapshotId ?? row.at,
          cells: [
            row.at,
            row.snapshot?.failureRate === null || !row.snapshot
              ? 'Unavailable'
              : `${row.snapshot.failureRate.toFixed(4)}%`,
            row.snapshot?.failedCount ?? '—',
            row.snapshot?.errorCount ?? '—',
            row.snapshot?.executedCount ?? '—',
            row.snapshot
              ? `${row.snapshot.selectedRunCount} / ${row.snapshot.contributingRunCount}`
              : '—',
            row.snapshot ? (
              <Button
                key="evidence"
                variant="outline"
                size="sm"
                asChild
              >
                <Link href={errorRateDetailsPath(projectId, row.snapshot.snapshotId)}>Calculation #{row.snapshot.snapshotId}</Link>
              </Button>
            ) : (
              'No saved calculation'
            ),
          ],
        }))}
      />
      {totalPages > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Earlier calculations
          </Button>
          <span className="text-xs">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            disabled={page === totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Later calculations
          </Button>
        </div>
      )}
    </>
  );
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <MetricSummary
        title="Failed or errored automated results"
        context={view === 'number' ? 'Latest saved calculation · lower is better' : `${metricPeriod(history.period)} · lower is better`}
      />
      {view === 'number' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center gap-1">
          <NumberValue
            value={latest?.failureRate ?? null}
            unit="%"
            onClick={latest ? () => viewCalculation(latest.snapshotId) : undefined}
            actionLabel={
              latest ? `View calculation #${latest.snapshotId}` : undefined
            }
          />
          {latest && latest.executedCount > 0 && <p className="text-center text-sm tabular-nums">
            {(latest.failedCount + latest.errorCount).toLocaleString()} of {latest.executedCount.toLocaleString()} executed results failed or errored
          </p>}
          {latest && <Link href={errorRateDetailsPath(projectId, latest.snapshotId)} className="rounded-sm text-sm text-[var(--primary)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--primary)]">View breakdown →</Link>}
          {!latest && history.current.availability === 'not_configured' && <Link href={`/projects/${projectId}/settings/automation-reporting`} className="rounded-sm text-center text-sm text-[var(--primary)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--primary)]">Select runs in Test Runs Measurement →</Link>}
          <p
            className="text-center text-xs text-[var(--muted-foreground)]"
            title={latest?.calculatedAt}
          >
            {latest
              ? `Updated ${latest.calculatedAt.slice(0, 10)} UTC`
              : 'No saved calculation yet.'}
          </p>
          {numberStatus && (
            <p
              role="status"
              className="text-center text-xs text-[var(--muted-foreground)]"
            >
              {numberStatus}
            </p>
          )}
        </div>
      ) : history.points.length ? (
        view === 'table' ? (
          table
        ) : (
          <>
            <NumericSeries
              points={calculationSeries(history)}
              from={history.period.from}
              to={history.period.to}
              variant={view === 'bar' ? 'bar' : 'line'}
              unit="%"
              domain={[0, 100]}
              onSelect={viewCalculation}
              labelMode={labelMode}
            />
            <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
              <span
                className="size-2 rounded-full bg-[var(--chart-5)]"
                aria-hidden="true"
              />
              Error rate (%)
            </p>
          </>
        )
      ) : (
        <p role="status">No saved calculation in this period.</p>
      )}
      {view === 'table' && history.metadata.missingDays.length > 0 && (
        <p role="status" className="text-xs text-[var(--muted-foreground)]">
          {history.metadata.missingDays.length} UTC day(s) have no saved
          calculation. Gaps are not zero error rates.
        </p>
      )}
      {view === 'table' && history.metadata.partialHistory && (
        <p role="status" className="text-sm">
          This period starts before the 396-day retention window. Older history
          may have expired.
        </p>
      )}
      {view === 'table' &&
        !history.points.length &&
        history.metadata.oldestRetainedAt && (
          <p className="text-xs">
            Oldest retained calculation: {history.metadata.oldestRetainedAt}.
          </p>
        )}
      {view === 'table' && history.current.availability === 'stale' && (
        <p
          role="status"
          className="rounded-md bg-[var(--destructive)]/10 p-3 text-xs text-[var(--destructive)]"
        >
          The current project report is stale; a daily refresh is pending or
          overdue. Historical points remain saved values.
        </p>
      )}
      {view === 'table' && history.current.availability === 'not_configured' && (
        <p role="status" className="text-xs">
          No automated runs are currently selected. Previously saved history is
          preserved.
        </p>
      )}
      {view === 'table' && history.current.availability === 'awaiting_refresh' && (
        <p role="status" className="text-xs">
          The first project calculation is awaiting the daily refresh.
        </p>
      )}
      {view === 'table' && history.current.selectionsChangedAt &&
        latest &&
        new Date(history.current.selectionsChangedAt) >
          new Date(latest.calculatedAt) && (
          <p className="text-xs">
            Measurement settings were updated after this calculation.
            Snapshot counts describe the runs and exclusion policy used at calculation time.
          </p>
        )}
    </div>
  );
}
