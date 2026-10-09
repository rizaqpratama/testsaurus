'use client';
import { useEffect, useId, useState } from 'react';
import DistributionChart from '../views/DistributionChart';
import MetricSummary from '../views/MetricSummary';
import Link from 'next/link';
import type { DashboardWidget, TestCaseHealthPage, TestCaseHealthScenario, TestCaseHealthState, TestCaseHealthSummary } from '@testsaurus/shared';
import { dashboardsApi } from '@/lib/api/dashboards';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { chartLabel, chartLabelMode } from '../views/chart-labels';

const states: TestCaseHealthState[] = ['healthy', 'flaky', 'failing', 'unknown'];
const labels: Record<TestCaseHealthState, string> = { healthy: 'Healthy', flaky: 'Flaky', failing: 'Failing', unknown: 'Unknown' };
const colors: Record<TestCaseHealthState, string> = {
  healthy: 'var(--success-ink)', flaky: 'var(--semantic-warning)', failing: 'var(--destructive)', unknown: 'var(--muted)',
};
const criteria: Record<TestCaseHealthState, string> = { healthy: '90–100% passed', flaky: '50–<90% passed', failing: 'Below 50% passed', unknown: 'No qualifying results' };
const reason: Record<string, string> = {
  never_run: 'No completed automated execution found',
  no_recent_results: 'No recent execution in the selected recency window',
  only_excluded_results: 'Only skipped or other non-qualifying results found recently',
  identity_missing: 'No reliable scenario reference is available',
};

function HealthScenarioRow({ projectId, scenario, historyWindowSize }: { projectId: number; scenario: TestCaseHealthScenario; historyWindowSize: number }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const failedCount = scenario.evidence.filter((item) => item.outcome === 'failed').length;
  const errorCount = scenario.evidence.filter((item) => item.outcome === 'error').length;
  const toggleLabel = scenario.evidence.length
    ? expanded ? 'Hide runs' : `Show runs (${scenario.evidence.length})`
    : expanded ? 'Hide details' : 'Show details';

  return <article className="rounded-lg border border-[var(--border)] p-3">
    <div className="min-w-0">
      <p className="text-xs text-[var(--muted-foreground)]">{scenario.tcRefId ?? `Case #${scenario.testCaseId}`}</p>
      <h3 className="min-h-12 break-words font-semibold leading-6">{scenario.title}</h3>
    </div>
    <div className="mt-2 grid gap-2 text-xs sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <p className="min-w-0">{scenario.sampleCount ? <>
        {scenario.passedCount}/{scenario.sampleCount} passed · {failedCount}/{scenario.sampleCount} failed
        {errorCount > 0 ? ` · ${errorCount}/${scenario.sampleCount} errors` : ''}
      </> : 'No qualifying results'} · {scenario.sampleCount}/{historyWindowSize} observations</p>
      <Button type="button" variant="outline" size="sm" aria-label={`${expanded ? 'Hide' : 'Show'} ${scenario.evidence.length ? 'runs' : 'details'} for ${scenario.title}`} aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded((value) => !value)}>
        {toggleLabel}
      </Button>
    </div>
    <div id={detailsId} hidden={!expanded} className="mt-2 border-t border-[var(--border)] pt-2">
      {expanded && <>
        <p className="text-xs text-[var(--muted-foreground)]">{scenario.reason !== 'observed' ? `${reason[scenario.reason]} · ` : ''}{scenario.lastExecutionAt ? `Last completed build ${new Date(scenario.lastExecutionAt).toLocaleString()}` : 'No completed build time'}{scenario.excludedCount ? ` · ${scenario.excludedCount} skipped/other results excluded` : ''}</p>
        {scenario.evidence.length ? <div className="mt-2 flex flex-wrap gap-1" aria-label={`Recent results for ${scenario.title}`}>
          {scenario.evidence.map((item) => <Link key={item.itemId} href={`/projects/${projectId}/test-runs/${item.runId}?build=${item.executionIndex}`} title={`${item.runName} build #${item.executionIndex}: ${item.outcome}, ${new Date(item.finishedAt).toLocaleString()}`} className="max-w-full truncate rounded-md border border-[var(--border)] px-2 py-1 text-xs hover:underline" style={{ color: item.outcome === 'passed' ? 'var(--success-ink)' : 'var(--destructive)', backgroundColor: item.outcome === 'passed' ? 'var(--chart-2)' : 'color-mix(in srgb, var(--destructive) 10%, transparent)' }}>
            <span className="sr-only">Open </span>{item.outcome === 'passed' ? '✓ Passed' : item.outcome === 'error' ? '! Error' : '× Failed'} · {item.runName} #{item.executionIndex}
          </Link>)}
        </div> : <p className="mt-2 text-xs text-[var(--muted-foreground)]">No qualifying runs to show.</p>}
      </>}
    </div>
  </article>;
}

function HealthDetails({ projectId, summary, state }: { projectId: number; summary: TestCaseHealthSummary; state: TestCaseHealthState }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<TestCaseHealthPage | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const timeout = window.setTimeout(() => setQuery(search), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    dashboardsApi.healthScenarios(projectId, {
      config: summary.config, state, search: query, page, limit: 20, evaluatedAt: summary.evaluatedAt,
    }, controller.signal).then((response) => {
      setResult(response.data);
      setLoading(false);
    }).catch(() => {
      if (!controller.signal.aborted) { setError(true); setLoading(false); }
    });
    return () => controller.abort();
  }, [projectId, summary.config.historyWindowSize, summary.config.recencyDays, summary.evaluatedAt, state, query, page]);
  return <div className="grid min-h-0 gap-3">
    <label className="grid gap-1 text-sm">Search scenarios
      <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} className="rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2" placeholder="Title or case reference" />
    </label>
    <p className="text-xs text-[var(--muted-foreground)]">Current state from up to {summary.config.historyWindowSize} qualifying builds in the last {summary.config.recencyDays} days. Evaluated {new Date(summary.evaluatedAt).toLocaleString()}.</p>
    {loading && <p role="status">Loading scenarios…</p>}
    {error && <p role="alert" className="text-[var(--destructive)]">Could not load scenarios. Close and reopen to retry.</p>}
    {!loading && !error && result && <>
      {result.summary.counts[state] !== summary.counts[state] && <p role="status" className="text-xs text-[var(--muted-foreground)]">Execution data changed since the widget loaded; these are the current results.</p>}
      <div className="max-h-[55vh] space-y-3 overflow-auto pr-1">
        {result.scenarios.length === 0 && <p>No matching scenarios.</p>}
        {result.scenarios.map((scenario) => <HealthScenarioRow key={scenario.key} projectId={projectId} scenario={scenario} historyWindowSize={summary.config.historyWindowSize} />)}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span>{result.total} scenario{result.total === 1 ? '' : 's'} · page {page}</span>
        <div className="flex gap-2"><button className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40" disabled={page * result.limit >= result.total} onClick={() => setPage(page + 1)}>Next</button></div>
      </div>
    </>}
  </div>;
}

export default function HealthView({ projectId, summary, widget }: { projectId: number; summary: TestCaseHealthSummary; widget: DashboardWidget }) {
  const [selected, setSelected] = useState<TestCaseHealthState | null>(null);
  const total = summary.totalScenarios;
  const labelMode = chartLabelMode(widget);
  return <>
    <div className="flex h-full min-h-0 flex-col gap-2 text-[var(--foreground)]">
      <MetricSummary title={`${summary.counts.flaky + summary.counts.failing} of ${total} scenarios flaky or failing`} context={`Up to ${summary.config.historyWindowSize} recent builds per scenario · last ${summary.config.recencyDays} days`} />
      {total === 0 ? <p className="text-sm text-[var(--muted-foreground)]">No active automated scenarios are available.</p> : null}
      {(widget.viewKey === 'pie' || widget.viewKey === 'donut') && total > 0 && <DistributionChart segments={states.map((state) => ({ key: state, label: labels[state], count: summary.counts[state], color: colors[state] }))} donut={widget.viewKey === 'donut'} labelMode={labelMode} centerLabel="scenarios" ariaLabel={states.map((state) => `${labels[state]} ${summary.counts[state]}`).join(', ')} />}
      <div className={widget.viewKey === 'table' ? 'grid gap-1' : 'grid grid-cols-2 gap-2'}>
        {states.map((state) => <button key={state} type="button" onClick={() => setSelected(state)} className="flex min-w-0 items-center justify-between gap-2 rounded-md border border-[var(--border)] px-3 py-2 text-left text-xs hover:bg-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]" aria-label={`${labels[state]}: ${summary.counts[state]} scenarios. View details.`}>
          <span className="flex min-w-0 items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colors[state] }} aria-hidden="true" /><span className="flex min-w-0 flex-col gap-0.5"><span className="font-medium">{labels[state]}</span><span className="text-[var(--muted-foreground)]">{criteria[state]}</span></span></span>
          <span className="text-base font-semibold tabular-nums">{widget.viewKey === 'bar' && labelMode !== 'none' ? chartLabel(summary.counts[state], total, labelMode) : summary.counts[state]}</span>
        </button>)}
      </div>
      {widget.viewKey === 'bar' && total > 0 && <div className="flex h-3 shrink-0 overflow-hidden rounded-full" role="img" aria-label={states.map((state) => `${labels[state]} ${summary.counts[state]}`).join(', ')}>{states.map((state) => <span key={state} style={{ width: `${summary.counts[state] / total * 100}%`, backgroundColor: colors[state] }} />)}</div>}
      <p className="text-xs text-[var(--muted-foreground)]">Select a state to view scenarios and runs · updated {new Date(summary.evaluatedAt).toLocaleString()}</p>
    </div>
    <Dialog open={selected !== null} onOpenChange={(open) => { if (!open) setSelected(null); }}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-3xl">
        <DialogHeader><DialogTitle>{selected ? labels[selected] : ''} scenarios</DialogTitle><DialogDescription>Recent automated execution evidence for the selected state.</DialogDescription></DialogHeader>
        {selected && <HealthDetails key={selected} projectId={projectId} summary={summary} state={selected} />}
      </DialogContent>
    </Dialog>
  </>;
}
