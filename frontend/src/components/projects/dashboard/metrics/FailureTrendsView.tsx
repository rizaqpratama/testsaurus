'use client';
import { useEffect, useState } from 'react';
import MetricSummary, { metricPeriod } from '../views/MetricSummary';
import Link from 'next/link';
import type { DashboardWidget, ExecutionPeriodBounds, FailureRankingSort, FailureTrendContributors, FailureTrendSeries, RecurringFailureRanking } from '@testsaurus/shared';
import { dashboardsApi } from '@/lib/api/dashboards';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { DataTable, NumericSeries } from '../views/NumericViews';
import { chartLabelMode } from '../views/chart-labels';

type Selection = { day: string; scenarioKey?: never } | { scenarioKey: string; day?: never };
const formatPercent = (value: number | null) => value === null ? 'No data' : `${value.toFixed(1)}%`;
const measureOf = (widget: DashboardWidget) => widget.viewConfig.measure === 'failure_count' || (widget.viewConfig.measure !== 'failure_percentage' && widget.metricKey === 'recurring_failure_ranking') ? 'failure_count' : 'failure_percentage';

function EvidenceDialog({ projectId, period, selection, onClose }: { projectId: number; period: ExecutionPeriodBounds; selection: Selection | null; onClose: () => void }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<FailureTrendContributors | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => { setPage(1); }, [selection?.day, selection?.scenarioKey]);
  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    setLoading(true); setError(false);
    dashboardsApi.failureContributors(projectId, { period, ...selection, page, limit: 20 }, controller.signal).then((response) => {
      setResult(response.data); setLoading(false);
    }).catch(() => { if (!controller.signal.aborted) { setError(true); setLoading(false); } });
    return () => controller.abort();
  }, [projectId, period.from, period.to, selection?.day, selection?.scenarioKey, page]);
  return <Dialog open={Boolean(selection)} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
    <DialogHeader><DialogTitle>{selection?.day ? `Results on ${selection.day} UTC` : 'Scenario results'}</DialogTitle><DialogDescription>Completed automated results in the widget period. Each link opens the recorded build.</DialogDescription></DialogHeader>
    {loading && <p role="status">Loading results…</p>}
    {error && <p role="alert" className="text-[var(--destructive)]">Could not load results.</p>}
    {!loading && !error && result && <>
      <div className="max-h-[55vh] space-y-2 overflow-auto">
        {result.rows.length === 0 && <p>No contributing results.</p>}
        {result.rows.map((row) => <article key={row.itemId} className="rounded-md border border-[var(--border)] p-2 text-sm">
          <div className="flex flex-wrap justify-between gap-1"><span className="font-semibold">{row.title}</span><span className={row.outcome === 'passed' ? 'text-[var(--success-ink)]' : 'text-[var(--destructive)]'}>{row.outcome === 'passed' ? '✓ Passed' : row.outcome === 'error' ? '! Error' : '× Failed'}</span></div>
          <p className="text-xs text-[var(--muted-foreground)]">{row.tcRefId} · {new Date(row.finishedAt).toLocaleString()}</p>
          <div className="flex flex-wrap gap-3 text-xs"><Link className="text-[var(--primary)] underline" href={`/projects/${projectId}/test-runs/${row.runId}?build=${row.executionIndex}`}>{row.runName} build #{row.executionIndex}</Link>{row.externalUrl && <a href={row.externalUrl} target="_blank" rel="noopener noreferrer" className="underline">External build</a>}</div>
        </article>)}
      </div>
      <div className="flex items-center justify-between text-xs"><span>{result.total} results · page {page}</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={page * result.limit >= result.total} onClick={() => setPage(page + 1)} className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40">Next</button></div></div>
    </>}
  </DialogContent></Dialog>;
}

export function FailureTrendView({ projectId, widget, series }: { projectId: number; widget: DashboardWidget; series: FailureTrendSeries }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [showEmptyDays, setShowEmptyDays] = useState(false);
  const activeDays = series.days.filter((day) => day.qualifyingCount > 0);
  const emptyDays = series.days.length - activeDays.length;
  const failures = series.days.reduce((sum, day) => sum + day.failureCount, 0);
  const executions = series.days.reduce((sum, day) => sum + day.qualifyingCount, 0);
  const measure = measureOf(widget);
  const labelMode = chartLabelMode(widget);
  const bucketTime = (day: string) => {
    const start = Math.max(Date.parse(`${day}T00:00:00.000Z`), Date.parse(series.period.from));
    const end = Math.min(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000, Date.parse(series.period.to));
    return new Date(start + Math.max(0, end - start) / 2).toISOString();
  };
  const points = series.days.map((day, index) => ({ id: day.qualifyingCount ? index + 1 : undefined,
    at: bucketTime(day.day), value: measure === 'failure_count' ? day.failureCount : day.failurePercentage,
    count: day.failureCount, percentage: day.failurePercentage,
    label: `${day.day}: ${day.failedCount} failed, ${day.errorCount} errored, ${day.qualifyingCount} qualifying; ${formatPercent(day.failurePercentage)}` }));
  return <>
    <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
      <MetricSummary title={executions ? `${formatPercent(failures / executions * 100)} failure rate · ${failures.toLocaleString()} of ${executions.toLocaleString()} results` : 'No completed automated results in this period'} context={`${metricPeriod(series.period)} · failed + errored results`} />
      {widget.viewKey === 'table' && emptyDays > 0 && <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs text-[var(--muted-foreground)]"><input type="checkbox" checked={showEmptyDays} onChange={(event) => setShowEmptyDays(event.target.checked)} className="size-4 accent-[var(--primary)]" />Show {emptyDays} days with no results</label>}
      {widget.viewKey === 'table' && !showEmptyDays && !activeDays.length && <p role="status" className="text-xs text-[var(--muted-foreground)]">No days with completed results. Enable empty days to see the full period.</p>}
      {widget.viewKey === 'table' ? <DataTable headers={['Day (UTC)', 'Failed', 'Errored', 'Results', 'Failure rate']} rows={(showEmptyDays ? series.days : activeDays).map((day) => ({ key: day.day, cells: [<button key="day" type="button" disabled={!day.qualifyingCount} onClick={() => setSelection({ day: day.day })} className="text-[var(--primary)] underline disabled:text-[var(--muted-foreground)] disabled:no-underline">{day.day}</button>, day.failedCount, day.errorCount, day.qualifyingCount, formatPercent(day.failurePercentage)] }))} /> : <NumericSeries points={points} from={series.period.from} to={series.period.to} variant={widget.viewKey === 'bar' ? 'bar' : 'line'} unit={measure === 'failure_count' ? '' : '%'} domain={measure === 'failure_percentage' ? [0, 100] : undefined} labelMode={labelMode} onSelect={(id) => setSelection({ day: series.days[id - 1].day })} ariaLabel={`${measure === 'failure_count' ? 'Failure count' : 'Failure percentage'} by UTC day. Select a point for contributing results.`} />}
      <p className="text-xs text-[var(--muted-foreground)]">Select a day to see contributing results · UTC days{series.excludedAmbiguousCount ? ` · ${series.excludedAmbiguousCount} results lack reliable scenario identity` : ''}</p>
    </div>
    <EvidenceDialog projectId={projectId} period={series.period} selection={selection} onClose={() => setSelection(null)} />
  </>;
}

function RankingDialog({ projectId, ranking, open, onClose, onSelect }: { projectId: number; ranking: RecurringFailureRanking; open: boolean; onClose: () => void; onSelect: (key: string) => void }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<RecurringFailureRanking | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(); setError(false);
    dashboardsApi.failureRanking(projectId, { period: ranking.period, sortBy: ranking.sortBy, page, limit: 20 }, controller.signal).then((response) => setResult(response.data)).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [open, projectId, ranking.period.from, ranking.period.to, ranking.sortBy, page]);
  return <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}><DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl"><DialogHeader><DialogTitle>Recurring failures</DialogTitle><DialogDescription>At least two failed or errored builds in the selected period. Health labels are current.</DialogDescription></DialogHeader>
    {error && <p role="alert">Could not load rankings.</p>}
    {!result && !error && <p role="status">Loading rankings…</p>}
    {result && <><div className="max-h-[55vh] space-y-2 overflow-auto">{result.rows.map((row) => <button key={row.key} type="button" onClick={() => onSelect(row.key)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] p-2 text-left text-sm hover:bg-[var(--accent)]"><span>{row.title}<span className="block text-xs text-[var(--muted-foreground)]">{row.tcRefId} · current health: {row.currentHealth === 'not_applicable' ? 'not applicable' : row.currentHealth}</span><span className="block text-xs text-[var(--muted-foreground)]">Last failure {new Date(row.latestFailureAt).toLocaleString()}</span></span><span>{row.failureCount}/{row.qualifyingCount} failures · {formatPercent(row.failurePercentage)}</span></button>)}</div><div className="flex justify-between text-xs"><span>{result.total} scenarios · page {page}</span><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={page * result.limit >= result.total} onClick={() => setPage(page + 1)} className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40">Next</button></div></div></>}
  </DialogContent></Dialog>;
}

export function RecurringFailuresView({ projectId, widget, ranking }: { projectId: number; widget: DashboardWidget; ranking: RecurringFailureRanking }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [showAll, setShowAll] = useState(false);
  const measure = measureOf(widget);
  const labelMode = chartLabelMode(widget);
  const max = Math.max(1, ...ranking.rows.map((row) => measure === 'failure_count' ? row.failureCount : row.failurePercentage));
  return <>
    <div className="flex h-full min-h-0 flex-col gap-2 text-sm">
      <MetricSummary title={`${ranking.total.toLocaleString()} scenarios with repeated failures`} context={`${metricPeriod(ranking.period)} · failed or errored at least twice`} />
      {ranking.total === 0 && <p className="text-[var(--muted-foreground)]">No scenario failed or errored at least twice in this period.</p>}
      {widget.viewKey === 'table' ? <DataTable headers={['Scenario', 'Failed', 'Errored', 'Results', 'Failure rate', 'Latest failure', 'Current health']} rows={ranking.rows.map((row) => ({ key: row.key, cells: [<button key="scenario" type="button" onClick={() => setSelection({ scenarioKey: row.key })} className="text-left text-[var(--primary)] underline">{row.title}</button>, row.failedCount, row.errorCount, row.qualifyingCount, formatPercent(row.failurePercentage), new Date(row.latestFailureAt).toLocaleString(), row.currentHealth === 'not_applicable' ? 'Not applicable' : row.currentHealth] }))} /> : <div className="flex min-h-0 flex-col gap-3 overflow-auto">{ranking.rows.map((row) => {
        const fraction = (measure === 'failure_count' ? row.failureCount : row.failurePercentage) / max;
        const barValue = labelMode === 'number' ? row.failureCount.toLocaleString() : formatPercent(row.failurePercentage);
        return <button key={row.key} type="button" onClick={() => setSelection({ scenarioKey: row.key })} className="w-full rounded-md p-2 text-left hover:bg-[var(--muted)]/40 focus-visible:outline-2 focus-visible:outline-[var(--primary)]">
          <span className="flex items-start justify-between gap-3 text-sm"><span className="min-w-0 break-words">{row.title}</span><span className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1 font-semibold tabular-nums">{labelMode === 'none' ? `${row.failureCount}/${row.qualifyingCount}` : barValue}</span></span>
          <span className="mt-2 block h-2 rounded-full bg-[var(--border)]"><span className="block h-full rounded-full bg-[var(--destructive)]" style={{ width: `${fraction * 100}%` }} /></span>
          <span className="mt-2 block text-xs text-[var(--muted-foreground)]">{row.failedCount} failed · {row.errorCount} errored · {row.qualifyingCount} results · latest {new Date(row.latestFailureAt).toLocaleString()} · current health: {row.currentHealth === 'not_applicable' ? 'not applicable' : row.currentHealth}</span>
        </button>;
      })}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]"><span>Select a scenario to view its runs · health reflects recent builds{ranking.excludedAmbiguousCount > 0 ? ` · ${ranking.excludedAmbiguousCount} results lack reliable identity` : ''}</span>{ranking.total > ranking.rows.length && <button type="button" onClick={() => setShowAll(true)} className="text-[var(--primary)] underline">View all {ranking.total} scenarios</button>}</div>
    </div>
    <RankingDialog projectId={projectId} ranking={ranking} open={showAll} onClose={() => setShowAll(false)} onSelect={(key) => { setShowAll(false); setSelection({ scenarioKey: key }); }} />
    <EvidenceDialog projectId={projectId} period={ranking.period} selection={selection} onClose={() => setSelection(null)} />
  </>;
}
