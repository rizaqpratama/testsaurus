'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { ErrorRateContributors, ErrorRateRuns } from '@testsaurus/shared';
import { projectsApi } from '@/lib/api/projects';
import { ApiError } from '@/lib/api/client';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import NativeSelect from '@/components/ui/Select';
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/Field';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { DataTable } from '../views/NumericViews';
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
  const selected = summary?.runs.find((run) => run.testRunId === runId) ?? (runId === undefined ? summary?.runs[0] : undefined);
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
          <h2 className="text-sm text-[var(--muted-foreground)]">Overall error rate</h2>
          <p className="text-3xl font-normal"><Rate value={summary.snapshot.failureRate} /></p>
          <p className="text-xs text-[var(--muted-foreground)]">Lower is better</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">Executed results</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.snapshot.executedCount.toLocaleString()}</p>
          <p className="text-xs text-[var(--muted-foreground)]">{summary.snapshot.failedCount.toLocaleString()} failed + {summary.snapshot.errorCount.toLocaleString()} errored</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">{summary.evidence.complete ? 'Included builds' : 'Available saved builds'}</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.buildCount.toLocaleString()}</p>
          <p className="text-xs text-[var(--muted-foreground)]">Up to 30 per measured test run</p>
        </div>
        <div className="flex flex-col gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
          <h2 className="text-sm text-[var(--muted-foreground)]">Contributing test runs</h2>
          <p className="text-3xl font-normal tabular-nums">{summary.snapshot.contributingRunCount}</p>
          <p className="text-xs text-[var(--muted-foreground)]">Of {summary.snapshot.selectedRunCount} selected at calculation time</p>
        </div>
      </section>
      <section aria-labelledby="measured-runs-heading" className="flex flex-col gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
        <div className="flex flex-col gap-1">
          <h2 id="measured-runs-heading" className="text-lg font-semibold">Error rate by test run</h2>
          <p className="text-sm text-[var(--muted-foreground)]">Compare all contributing runs. Use the test run selector below to explore their builds.</p>
        </div>
        {summary.runs.length ? <DataTable headers={['Test run', 'Builds', 'Executed', 'Failed', 'Errored', 'Error rate']} rows={summary.runs.map((run) => ({
          key: run.testRunId,
          cells: [run.testRunName, run.buildCount, run.executedCount.toLocaleString(), run.failedCount.toLocaleString(), run.errorCount.toLocaleString(), <Rate key="rate" value={run.failureRate} />],
        }))} /> : <EmptyState title="No saved builds" description="No contributor builds are available for this calculation. An unavailable rate is not a zero error rate." />}
        {summary.evidence.complete && summary.snapshot.selectedRunCount > summary.snapshot.contributingRunCount && <p className="text-sm text-[var(--muted-foreground)]">{summary.snapshot.selectedRunCount - summary.snapshot.contributingRunCount} selected test run(s) contributed no builds. Their names were not saved with this calculation.</p>}
      </section>
      {summary.runs.length > 0 && <section aria-labelledby="build-breakdown-heading" className="flex flex-col gap-5 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-5">
        <h2 id="build-breakdown-heading" className="text-lg font-semibold">Build breakdown</h2>
        <FieldGroup className="max-w-lg">
          <Field data-disabled={switchingRun || undefined}>
            <FieldLabel htmlFor="error-rate-test-run">Test run</FieldLabel>
            <NativeSelect
              id="error-rate-test-run"
              value={selectedId === undefined ? '' : String(selectedId)}
              disabled={switchingRun}
              aria-describedby="error-rate-run-help"
              onChange={(event) => {
                const nextRun = Number(event.target.value);
                if (nextRun !== selectedId) startRunSwitch(() => router.push(runPath(nextRun), { scroll: false }));
              }}
            >
              <option value="" disabled>Choose a test run</option>
              {summary.runs.map((run) => <option key={run.testRunId} value={run.testRunId}>{run.testRunName} · {run.buildCount} builds</option>)}
            </NativeSelect>
            <FieldDescription id="error-rate-run-help">Switch test runs to see their included builds. The overall calculation stays the same.</FieldDescription>
          </Field>
        </FieldGroup>
        {switchingRun && <p role="status" className="text-sm text-[var(--muted-foreground)]">Switching test run…</p>}
        {!selected ? <Alert><AlertTitle>Test run unavailable in this calculation</AlertTitle><AlertDescription>Choose a test run from the selector to see its saved builds.</AlertDescription></Alert> : <div className="flex flex-col gap-4" aria-busy={switchingRun}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="included-builds-heading" className="break-words text-lg font-semibold">{selected.testRunName}</h2>
            <p className="text-sm text-[var(--muted-foreground)]">{selected.buildCount} {summary.evidence.complete ? 'included' : 'available saved'} builds · Most recently completed first</p>
          </div>
          <dl className="flex w-full flex-col gap-1 rounded-md border border-[var(--border)] bg-[var(--canvas-soft)] px-4 py-3 sm:w-auto sm:min-w-56">
            <dt className="text-sm font-medium">Combined run error rate</dt>
            <dd className="text-3xl font-normal"><Rate value={selected.failureRate} /></dd>
          </dl>
        </div>
        {currentBuilds?.error ? <LoadFailure error={currentBuilds.error} retry={() => setBuildRetry((n) => n + 1)} /> : !currentBuilds?.data ? <p role="status">Loading builds for {selected.testRunName}…</p> : <>
          {!currentBuilds.data.evidence.complete && summary.evidence.complete && <Alert variant="destructive"><AlertTitle>Saved contributor evidence is incomplete</AlertTitle><AlertDescription>Some saved evidence is unavailable. Refresh the page to reload the run summaries.</AlertDescription></Alert>}
          {currentBuilds.data.rows.length ? <DataTable headers={['Build', 'Completed (UTC)', 'Executed', 'Failed', 'Errored', 'Error rate', 'Source']} rows={currentBuilds.data.rows.map((build) => ({
            key: build.id,
            cells: [build.navigation.available ? <Link key="build" className="inline-flex items-center gap-1 text-[var(--primary)] underline underline-offset-4" href={`/projects/${projectId}/test-runs/${build.testRunId}?build=${build.executionIndex}`} target="_blank" rel="noopener noreferrer">Build #{build.executionIndex}<span className="sr-only"> (opens in a new tab)</span><ExternalLink className="size-3" aria-hidden="true" /></Link> : <span key="build" className="flex flex-col gap-1">Build #{build.executionIndex}<span className="text-xs text-[var(--muted-foreground)]">Live build unavailable</span></span>,
              <time key="completed" className="whitespace-nowrap" dateTime={build.finishedAt} title={build.finishedAt}>{dateTime(build.finishedAt)}</time>, build.executedCount.toLocaleString(), build.failedCount.toLocaleString(), build.errorCount.toLocaleString(), <Rate key="rate" value={build.failureRate} />,
              build.navigation.externalUrl?.startsWith('https://github.com/') ? <a key="source" className="inline-flex items-center gap-1 text-[var(--primary)] underline underline-offset-4" href={build.navigation.externalUrl} target="_blank" rel="noopener noreferrer">GitHub<span className="sr-only"> for build #{build.executionIndex} (opens in a new tab)</span><ExternalLink className="size-3" aria-hidden="true" /></a> : '—'],
          }))} /> : <p role="status">No builds on this page. <Link className="text-[var(--primary)] underline" href={runPath(selected.testRunId)} scroll={false}>Go to the first page</Link></p>}
          {currentBuilds.data.pagination.pages > 1 && <nav aria-label="Build pages" className="flex flex-wrap items-center gap-3">
            {page > 1 && <Button asChild variant="outline"><Link href={runPath(selected.testRunId, page - 1)} scroll={false}>Previous</Link></Button>}
            <span className="text-sm">Page {page} of {currentBuilds.data.pagination.pages}</span>
            {page < currentBuilds.data.pagination.pages && <Button asChild variant="outline"><Link href={runPath(selected.testRunId, page + 1)} scroll={false}>Next</Link></Button>}
          </nav>}
        </>}
        <p className="text-xs text-[var(--muted-foreground)]">These are saved results from this calculation. Deleted live builds keep their saved evidence.</p>
        </div>}
      </section>}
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
