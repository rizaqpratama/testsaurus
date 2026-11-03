'use client';

import { Fragment, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import type { ErrorRateContributors, ErrorRateRuns } from '@testsaurus/shared';
import { projectsApi } from '@/lib/api/projects';
import { ApiError } from '@/lib/api/client';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import BuildExclusionsPanel from './BuildExclusionsPanel';
import { errorRateDetailsPath } from './error-rate-presentation';

function Rate({ value }: { value: number | null }) {
  return <span title={value === null ? undefined : `${value.toFixed(4)}%`} className="tabular-nums">{value === null ? 'Unavailable' : `${value.toFixed(2)}%`}</span>;
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }).format(new Date(value));
}

interface LoadError { message: string; status?: number }
function loadError(error: unknown): LoadError {
  return {
    message: error instanceof Error ? error.message : 'Unable to load this calculation.',
    status: error instanceof ApiError ? error.status : undefined,
  };
}

function LoadFailure({ error, retry }: { error: LoadError; retry: () => void }) {
  return <Alert variant="destructive">
    <AlertTitle>{error.status === 404 ? 'Calculation or saved run unavailable' : error.status === 403 ? 'Access unavailable' : 'Unable to load saved evidence'}</AlertTitle>
    <AlertDescription>
      <p>{error.status === 404 ? 'This calculation may have expired, or the requested run has no saved builds in it.' : error.status === 403 ? 'You need permission to read test runs in this project.' : error.message}</p>
      {error.status !== 404 && error.status !== 403 && <Button variant="outline" onClick={retry}>Retry</Button>}
    </AlertDescription>
  </Alert>;
}

export default function ErrorRateDetails({ projectId, snapshotId, runId, page = 1 }: {
  projectId: number;
  snapshotId: number;
  runId?: number;
  page?: number;
}) {
  const router = useRouter();
  const [switchingRun, startRunSwitch] = useTransition();
  const [summary, setSummary] = useState<ErrorRateRuns | null>(null);
  const [summaryError, setSummaryError] = useState<LoadError | null>(null);
  const [summaryRetry, setSummaryRetry] = useState(0);
  const [builds, setBuilds] = useState<{ key: string; data?: ErrorRateContributors; error?: LoadError } | null>(null);
  const [buildRetry, setBuildRetry] = useState(0);
  const path = errorRateDetailsPath(projectId, snapshotId);
  const selected = summary?.runs.find((run) => run.testRunId === runId);
  const selectedId = selected?.testRunId;
  const buildKey = `${projectId}:${snapshotId}:${selectedId}:${page}`;
  const currentBuilds = builds?.key === buildKey ? builds : null;
  const runPath = (id: number, nextPage = 1) => `${path}?run=${id}&page=${nextPage}`;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setSummary(null);
    setSummaryError(null);
    projectsApi.getErrorRateRuns(projectId, snapshotId, controller.signal)
      .then(({ data }) => { if (active) setSummary(data); })
      .catch((error) => { if (active) setSummaryError(loadError(error)); });
    return () => { active = false; controller.abort(); };
  }, [projectId, snapshotId, summaryRetry]);

  useEffect(() => {
    if (selectedId === undefined) return;
    let active = true;
    const controller = new AbortController();
    setBuilds(null);
    projectsApi.getErrorRateContributors(projectId, snapshotId, page, controller.signal, selectedId)
      .then(({ data }) => { if (active) setBuilds({ key: buildKey, data }); })
      .catch((error) => { if (active) setBuilds({ key: buildKey, error: loadError(error) }); });
    return () => { active = false; controller.abort(); };
  }, [projectId, snapshotId, selectedId, page, buildKey, buildRetry]);

  return <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-6 text-[var(--foreground)]">
    <header className="flex flex-col gap-4">
      <div><Button asChild variant="link-neutral"><Link href={`/projects/${projectId}/dashboard`}><ArrowLeft data-icon="inline-start" />Back to dashboard</Link></Button></div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-normal">Error Rate</h1>
          <p className="text-sm text-[var(--muted-foreground)]">{summary ? <>Calculated <time dateTime={summary.snapshot.calculatedAt}>{dateTime(summary.snapshot.calculatedAt)} UTC</time> · Calculation #{snapshotId}</> : `Calculation #${snapshotId}`}</p>
        </div>
      </div>
    </header>
    {summaryError ? <LoadFailure error={summaryError} retry={() => setSummaryRetry((n) => n + 1)} /> : !summary ? <p role="status">Loading saved calculation…</p> : <>
      {!summary.evidence.complete && <Alert variant="destructive">
        <AlertTitle>Saved contributor evidence is incomplete</AlertTitle>
        <AlertDescription>The run and build totals below are partial and do not fully reconcile with the saved calculation. The overall error rate remains the original saved value.</AlertDescription>
      </Alert>}
      <section aria-label="Calculation summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">Error rate for all measured test runs</h2>
          <p className="text-3xl font-normal"><Rate value={summary.snapshot.failureRate} /></p>
          <p className="text-xs text-[var(--muted-foreground)]">Lower is better</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">Total executed test results</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.snapshot.executedCount.toLocaleString()}</p>
          <p className="text-xs text-[var(--muted-foreground)]">{summary.snapshot.failedCount.toLocaleString()} failed + {summary.snapshot.errorCount.toLocaleString()} errored</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">{summary.evidence.complete ? 'Total builds across test runs' : 'Available saved builds'}</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.buildCount.toLocaleString()}</p>
          <p className="text-xs text-[var(--muted-foreground)]">Up to 30 builds per test run</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">Measured test runs</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.snapshot.contributingRunCount}</p>
          <p className="text-xs text-[var(--muted-foreground)]">Of {summary.snapshot.selectedRunCount} selected for this calculation</p>
        </div>
      </section>
      <BuildExclusionsPanel key={projectId} projectId={projectId}>{({ canManage, renderBuildAction }) => <section aria-labelledby="measured-runs-heading" className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
        <div className="flex flex-col gap-1">
          <h2 id="measured-runs-heading" className="text-lg font-semibold">Error rate by test run</h2>
          <p className="text-sm text-[var(--muted-foreground)]">Expand a test run to see the builds counted in this saved calculation.</p>
        </div>
        {runId !== undefined && !selected && <Alert><AlertTitle>Test run unavailable in this calculation</AlertTitle><AlertDescription>Expand a test run below to see its saved builds.</AlertDescription></Alert>}
        {summary.runs.length ? <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Saved test run totals and included builds</caption>
            <thead><tr>{['Test run / build', 'Completed (UTC)', 'Builds', 'Test results', 'Failed', 'Errored', 'Error rate', 'CI build', ...(canManage ? ['Action'] : [])].map((heading) => <th key={heading} scope="col" className="whitespace-nowrap border-b border-[var(--border)] p-2 text-xs font-medium text-[var(--muted-foreground)]">{heading}</th>)}</tr></thead>
            {summary.runs.map((run) => {
              const expanded = selectedId === run.testRunId;
              return <Fragment key={run.testRunId}>
                <tbody><tr className="border-b border-[var(--border)] bg-[var(--canvas-soft)]">
                  <th scope="row" className="min-w-56 p-2 font-medium">
                    <Button variant="link-neutral" className="h-auto justify-start whitespace-normal py-2 text-left" aria-expanded={expanded} aria-controls={`run-builds-${run.testRunId}`} disabled={switchingRun} onClick={() => startRunSwitch(() => router.push(expanded ? path : runPath(run.testRunId), { scroll: false }))}>
                      {expanded ? <ChevronDown data-icon="inline-start" /> : <ChevronRight data-icon="inline-start" />}{run.testRunName}
                    </Button>
                  </th>
                  <td className="p-2 text-[var(--muted-foreground)]">—</td>
                  <td className="p-2 tabular-nums">{run.buildCount}</td>
                  <td className="p-2 tabular-nums">{run.executedCount.toLocaleString()}</td>
                  <td className="p-2 tabular-nums">{run.failedCount.toLocaleString()}</td>
                  <td className="p-2 tabular-nums">{run.errorCount.toLocaleString()}</td>
                  <td className="whitespace-nowrap p-2"><span className="block text-xs text-[var(--muted-foreground)]">Test run level error rate</span><span className="text-xl font-semibold"><Rate value={run.failureRate} /></span></td>
                  <td className="p-2 text-[var(--muted-foreground)]">—</td>
                  {canManage && <td className="p-2" />}
                </tr></tbody>
                <tbody id={`run-builds-${run.testRunId}`} hidden={!expanded}><tr>
                  <td colSpan={canManage ? 9 : 8} className={expanded ? 'border-b border-[var(--border)] px-5 py-2 text-xs text-[var(--muted-foreground)]' : undefined}>
                    {expanded && <>{run.buildCount} {summary.evidence.complete ? 'included' : 'available saved'} builds · Most recently completed first{switchingRun ? ' · Updating…' : ''}</>}
                  </td>
                </tr>
                {expanded && (currentBuilds?.error ? <tr><td colSpan={canManage ? 9 : 8} className="p-4"><LoadFailure error={currentBuilds.error} retry={() => setBuildRetry((n) => n + 1)} /></td></tr> : !currentBuilds?.data ? <tr><td colSpan={canManage ? 9 : 8} className="p-4"><p role="status">Loading builds for {run.testRunName}…</p></td></tr> : <>
                  {currentBuilds.data.rows.map((build) => <tr key={build.id} className="border-b border-[var(--border)] hover:bg-[var(--muted)]/40">
                    <th scope="row" className="py-3 pl-10 pr-2 font-normal">{build.navigation.available ? <Link className="inline-flex items-center gap-1 whitespace-nowrap text-[var(--primary)] underline underline-offset-4" href={`/projects/${projectId}/test-runs/${build.testRunId}?build=${build.executionIndex}`} target="_blank" rel="noopener noreferrer">Build #{build.executionIndex}<span className="sr-only"> (opens in a new tab)</span><ExternalLink className="size-3" aria-hidden="true" /></Link> : <span className="flex flex-col gap-1">Build #{build.executionIndex}<span className="text-xs text-[var(--muted-foreground)]">Live build unavailable</span></span>}</th>
                    <td className="whitespace-nowrap p-2"><time dateTime={build.finishedAt} title={build.finishedAt}>{dateTime(build.finishedAt)}</time></td>
                    <td className="p-2 text-[var(--muted-foreground)]">—</td>
                    <td className="p-2 tabular-nums">{build.executedCount.toLocaleString()}</td>
                    <td className="p-2 tabular-nums">{build.failedCount.toLocaleString()}</td>
                    <td className="p-2 tabular-nums">{build.errorCount.toLocaleString()}</td>
                    <td className="p-2"><Rate value={build.failureRate} /></td>
                    <td className="p-2">{build.navigation.externalUrl?.startsWith('https://github.com/') ? <a className="inline-flex items-center gap-1 text-[var(--primary)] underline underline-offset-4" href={build.navigation.externalUrl} target="_blank" rel="noopener noreferrer">GitHub<span className="sr-only"> for build #{build.executionIndex} (opens in a new tab)</span><ExternalLink className="size-3" aria-hidden="true" /></a> : '—'}</td>
                    {canManage && <td className="p-2">{renderBuildAction(build)}</td>}
                  </tr>)}
                  <tr><td colSpan={canManage ? 9 : 8} className="border-b border-[var(--border)] p-4 pl-10">
                    <div className="flex flex-col gap-3">
                      {!currentBuilds.data.evidence.complete && summary.evidence.complete && <Alert variant="destructive"><AlertTitle>Saved contributor evidence is incomplete</AlertTitle><AlertDescription>Some evidence is unavailable. Refresh to reload the run summaries.</AlertDescription></Alert>}
                      {!currentBuilds.data.rows.length && <p role="status">No builds on this page. <Link className="text-[var(--primary)] underline" href={runPath(run.testRunId)} scroll={false}>Go to the first page</Link></p>}
                      {currentBuilds.data.pagination.pages > 1 && <nav aria-label={`Build pages for ${run.testRunName}`} className="flex items-center gap-3">
                        {page > 1 && <Button asChild variant="outline"><Link href={runPath(run.testRunId, page - 1)} scroll={false}>Previous</Link></Button>}
                        <span>Page {page} of {currentBuilds.data.pagination.pages}</span>
                        {page < currentBuilds.data.pagination.pages && <Button asChild variant="outline"><Link href={runPath(run.testRunId, page + 1)} scroll={false}>Next</Link></Button>}
                      </nav>}
                      <p className="text-xs text-[var(--muted-foreground)]">Saved calculation evidence. Deleted live builds keep their saved results.</p>
                    </div>
                  </td></tr>
                </>)}
                </tbody>
              </Fragment>;
            })}
          </table>
        </div> : <EmptyState title="No saved builds" description="No contributor builds are available for this calculation. An unavailable rate is not a zero error rate." />}
        {summary.evidence.complete && summary.snapshot.selectedRunCount > summary.snapshot.contributingRunCount && <p className="text-sm text-[var(--muted-foreground)]">{summary.snapshot.selectedRunCount - summary.snapshot.contributingRunCount} selected test run(s) contributed no builds. Their names were not saved with this calculation.</p>}
      </section>}</BuildExclusionsPanel>
      <details className="rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5 text-sm">
        <summary className="cursor-pointer font-medium">How this error rate is calculated</summary>
        <div className="mt-3 flex flex-col gap-2 text-[var(--muted-foreground)]">
          <p>Each daily calculation uses up to the latest 30 eligible builds per selected test run from the preceding 90 days, after filtering statistical outliers. A build can contain many test results.</p>
          <p>Error rate = (failed + errored results) ÷ executed results × 100. Passed, failed, and errored results count as executed; skipped and unexecuted results are excluded.</p>
          <p>The project and run rates use combined result counts. Build percentages are not averaged. This page shows the evidence saved with calculation #{snapshotId}.</p>
        </div>
      </details>
    </>}
  </main>;
}
