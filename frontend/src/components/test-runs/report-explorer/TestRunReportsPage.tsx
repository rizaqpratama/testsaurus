'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AllureOutcome, ReportScenarioDetail, ReportScenarioPage, ReportScenarioSummary, TestRun, TestRunReportOverview } from '@/types';
import { ApiError } from '@/lib/api/client';
import { testRunReportsApi } from '@/lib/api/test-run-reports';
import { testRunsApi } from '@/lib/api/test-runs';
import Button from '@/components/ui/Button';
import TestRunPageTabs from '@/components/test-runs/TestRunPageTabs';
import ReportBuildHistory from './ReportBuildHistory';
import ReportScenarioDetailPanel from './ReportScenarioDetailPanel';
import ReportScenarioExplorer from './ReportScenarioExplorer';
import { displayReason, displayReportDiagnostic, formatDuration, formatTimestamp, OUTCOME_LABELS, REPORT_OUTCOMES, safeExternalHref } from './ReportPrimitives';

const REPORT_PAGE_SIZE = 50;
const MAX_POLL_MS = 30_000;
const INITIAL_POLL_MS = 2_000;

function positiveInteger(value: string | null): number | null {
  if (value == null || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function isAllureOutcome(value: string): value is AllureOutcome {
  return (REPORT_OUTCOMES as string[]).includes(value);
}

function reportErrorMessage(error: unknown, build: number | null): string {
  if (error instanceof ApiError && (error.status === 400 || error.status === 404)) {
    return build == null ? error.message : `Build #${build} could not be found or has no report access. ${error.message}`;
  }
  return error instanceof Error ? error.message : 'The native report could not be loaded.';
}

function setUrlQuery(router: ReturnType<typeof useRouter>, pathname: string, mutate: (params: URLSearchParams) => void, mode: 'push' | 'replace' = 'push') {
  const params = new URLSearchParams(window.location.search);
  mutate(params);
  const query = params.toString();
  const href = query ? `${pathname}?${query}` : pathname;
  if (mode === 'replace') router.replace(href, { scroll: false });
  else router.push(href, { scroll: false });
}

function OutcomeCard({
  outcome,
  count,
  active,
  onClick,
}: {
  outcome: AllureOutcome;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  const colorClass = outcome === 'passed'
    ? 'text-[var(--semantic-success)]'
    : outcome === 'failed' || outcome === 'broken'
      ? 'text-[var(--semantic-error)]'
      : outcome === 'unknown'
        ? 'text-[var(--semantic-warning)]'
        : 'text-[var(--muted-foreground)]';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-[var(--rounded-lg)] border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${active ? 'border-[var(--ink)] bg-[var(--canvas-soft)]' : 'border-[var(--hairline)] bg-[var(--surface-card)] hover:bg-[var(--canvas-soft)]'}`}
    >
      <span className="block text-xs text-[var(--muted-foreground)]">{OUTCOME_LABELS[outcome]}</span>
      <span className={`mt-1 block text-2xl font-semibold tabular-nums ${colorClass}`}>{count.toLocaleString()}</span>
    </button>
  );
}

function ProgressNotice({ overview }: { overview: TestRunReportOverview }) {
  if (overview.status !== 'queued' && overview.status !== 'processing') return null;
  const progress = overview.progress;
  return (
    <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4" role="status">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-[var(--ink)]">{overview.status === 'queued' ? 'Report generation is queued' : 'Report generation is processing'}</p>
        {progress && <p className="text-xs text-[var(--muted-foreground)]">{progress.completed.toLocaleString()} / {progress.total.toLocaleString()} complete</p>}
      </div>
      {progress && progress.total > 0 && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--surface-strong)]" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={Math.min(progress.completed, progress.total)}>
          <div className="h-full rounded-full bg-[var(--primary)] transition-[width]" style={{ width: `${Math.max(0, Math.min(100, (progress.completed / progress.total) * 100))}%` }} />
        </div>
      )}
      {overview.previousGeneration && <p className="mt-2 text-xs text-[var(--body)]">A previous published generation is still available while this one runs.</p>}
    </div>
  );
}

export default function TestRunReportsPage(props: { projectId: number; runId: number }) {
  const searchParams = useSearchParams();
  const buildKey = searchParams.getAll('build').join(',') || 'current';
  return <TestRunReportsPageContent key={`${props.projectId}:${props.runId}:${buildKey}`} {...props} />;
}

function TestRunReportsPageContent({ projectId, runId }: { projectId: number; runId: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const buildValues = searchParams.getAll('build');
  const buildValue = searchParams.get('build');
  const requestedBuild = positiveInteger(buildValue);
  const invalidBuild = buildValues.length > 1 || (buildValue != null && requestedBuild == null);
  const generationParam = searchParams.get('generation')?.trim() || null;
  const selectedScenarioId = searchParams.get('scenario');
  const queryParam = searchParams.get('q') ?? '';
  const selectedOutcomes = searchParams.getAll('outcome').filter(isAllureOutcome);
  const selectedTags = searchParams.getAll('tags');
  const selectedSuite = searchParams.get('suite') ?? '';
  const sortValue = searchParams.get('sort');
  const sort = sortValue === 'outcome' || sortValue === 'duration' ? sortValue : 'name';
  const pageParam = positiveInteger(searchParams.get('page')) ?? 1;
  const [queryDraft, setQueryDraft] = useState(queryParam);
  const [run, setRun] = useState<TestRun | null>(null);
  const [runLoading, setRunLoading] = useState(true);
  const [runError, setRunError] = useState<string | null>(null);
  const [overview, setOverview] = useState<TestRunReportOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [waitingForBuild, setWaitingForBuild] = useState(false);
  const [scenarioPageState, setScenarioPageState] = useState<{ key: string; data: ReportScenarioPage } | null>(null);
  const [scenarioErrorState, setScenarioErrorState] = useState<{ key: string; message: string } | null>(null);
  const [scenarioLoading, setScenarioLoading] = useState(false);
  const [detailState, setDetailState] = useState<{ key: string; data: ReportScenarioDetail } | null>(null);
  const [detailErrorState, setDetailErrorState] = useState<{ key: string; message: string } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenerationMessage, setRegenerationMessage] = useState<string | null>(null);
  const [regenerationError, setRegenerationError] = useState<string | null>(null);
  const [pollWarning, setPollWarning] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const overviewRef = useRef<TestRunReportOverview | null>(null);

  useEffect(() => setQueryDraft(queryParam), [queryParam]);

  useEffect(() => {
    let active = true;
    setRunLoading(true);
    setRunError(null);
    testRunsApi.get(runId)
      .then((response) => {
        if (response.data.projectId !== projectId) throw new Error('This test run does not belong to the selected project.');
        if (active) setRun(response.data);
      })
      .catch((error: unknown) => { if (active) setRunError(error instanceof Error ? error.message : 'Test run could not be loaded.'); })
      .finally(() => { if (active) setRunLoading(false); });
    return () => { active = false; };
  }, [projectId, runId]);

  useEffect(() => {
    if (invalidBuild) {
      setOverview(null);
      setOverviewLoading(false);
      setWaitingForBuild(false);
      setOverviewError('Build must be a single positive whole number.');
      return;
    }

    let active = true;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;
    let pollDelay = INITIAL_POLL_MS;
    let currentStatus: TestRunReportOverview['status'] | null = null;
    const controller = new AbortController();
    setOverview(null);
    overviewRef.current = null;
    setOverviewError(null);
    setOverviewLoading(true);
    setWaitingForBuild(false);
    setScenarioPageState(null);
    setScenarioErrorState(null);
    setDetailState(null);
    setDetailErrorState(null);

    const scheduleNext = () => {
      if (!active) return;
      pollTimer = setTimeout(() => { void load(); }, pollDelay);
      pollDelay = Math.min(MAX_POLL_MS, pollDelay * 2);
    };
    const load = async () => {
      try {
        const response = await testRunReportsApi.overview(projectId, runId, requestedBuild ?? undefined, { signal: controller.signal });
        if (!active) return;
        const next = response.data;
        currentStatus = next.status;
        overviewRef.current = next;
        setOverview(next);
        setOverviewError(null);
        setWaitingForBuild(false);
        setPollWarning(null);
        setOverviewLoading(false);
        if (requestedBuild == null) {
          const resolvedBuild = next.build;
          setUrlQuery(router, pathname, (params) => params.set('build', String(resolvedBuild)), 'replace');
        }
        if (next.status === 'queued' || next.status === 'processing') scheduleNext();
      } catch (error) {
        if (!active || controller.signal.aborted) return;
        const message = reportErrorMessage(error, requestedBuild);
        if (overviewRef.current) setPollWarning(message);
        else if (requestedBuild == null && error instanceof ApiError && error.status === 404) {
          setWaitingForBuild(true);
          setOverviewError(null);
          setOverviewLoading(false);
          scheduleNext();
          return;
        }
        else setOverviewError(message);
        setOverviewLoading(false);
        if (currentStatus === 'queued' || currentStatus === 'processing') scheduleNext();
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [invalidBuild, pathname, projectId, reloadVersion, requestedBuild, router, runId]);

  const overviewBuild = requestedBuild ?? overview?.build ?? null;
  const activeGeneration = generationParam ?? (
    overview?.generation ?? overview?.previousGeneration ?? null
  );
  const isPreviousEvidence = Boolean(activeGeneration && overview && (
    overview.previousGeneration === activeGeneration && overview.generation !== activeGeneration
  ));
  const canLoadGenerationEvidence = Boolean(overview && (overview.status === 'ready' || isPreviousEvidence));
  const scenarioRequestKey = JSON.stringify([
    projectId, runId, overviewBuild, activeGeneration, canLoadGenerationEvidence, queryParam, selectedOutcomes, selectedSuite, selectedTags, sort, pageParam,
  ]);
  const scenarioPage = scenarioPageState?.key === scenarioRequestKey ? scenarioPageState.data : null;
  const scenarioError = scenarioErrorState?.key === scenarioRequestKey ? scenarioErrorState.message : null;
  const detailRequestKey = JSON.stringify([projectId, runId, overviewBuild, activeGeneration, canLoadGenerationEvidence, selectedScenarioId]);
  const detail = detailState?.key === detailRequestKey ? detailState.data : null;
  const detailError = detailErrorState?.key === detailRequestKey ? detailErrorState.message : null;
  const hasCurrentSummary = Boolean(
    activeGeneration && overview?.status === 'ready' && activeGeneration === overview.generation && !isPreviousEvidence,
  );
  const showScenarioEvidence = isPreviousEvidence || Boolean(hasCurrentSummary && overview?.summary.total);

  const changeQuery = useCallback((mutate: (params: URLSearchParams) => void, mode: 'push' | 'replace' = 'push') => {
    setUrlQuery(router, pathname, mutate, mode);
  }, [pathname, router]);

  useEffect(() => {
    if (queryDraft === queryParam || invalidBuild) return;
    const timeout = setTimeout(() => {
      changeQuery((params) => {
        if (queryDraft.trim()) params.set('q', queryDraft.trim());
        else params.delete('q');
        params.delete('scenario');
        params.delete('page');
      });
    }, 300);
    return () => clearTimeout(timeout);
  }, [changeQuery, invalidBuild, queryDraft, queryParam]);

  useEffect(() => {
    if (!activeGeneration || !overviewBuild || invalidBuild || overviewError || overviewLoading || !canLoadGenerationEvidence) {
      setScenarioPageState(null);
      setScenarioErrorState(null);
      setScenarioLoading(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setScenarioPageState(null);
    setScenarioErrorState(null);
    setScenarioLoading(true);
    testRunReportsApi.scenarios(projectId, runId, {
      build: overviewBuild,
      generation: activeGeneration,
      q: queryParam || undefined,
      outcome: selectedOutcomes.length ? selectedOutcomes : undefined,
      suite: selectedSuite || undefined,
      tags: selectedTags.length ? selectedTags : undefined,
      sort,
      page: pageParam,
      limit: REPORT_PAGE_SIZE,
    }, { signal: controller.signal })
      .then((response) => { if (active) setScenarioPageState({ key: scenarioRequestKey, data: response.data }); })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setScenarioErrorState({ key: scenarioRequestKey, message: error instanceof Error ? error.message : 'Report scenarios could not be loaded.' });
        }
      })
      .finally(() => { if (active) setScenarioLoading(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeGeneration, canLoadGenerationEvidence, invalidBuild, overviewBuild, overviewError, overviewLoading, pageParam, projectId, queryParam, runId, scenarioRequestKey, selectedOutcomes.join('\u0000'), selectedSuite, selectedTags.join('\u0000'), sort]);

  useEffect(() => {
    if (!selectedScenarioId || !activeGeneration || !overviewBuild || invalidBuild || overviewError || overviewLoading || !canLoadGenerationEvidence) {
      setDetailState(null);
      setDetailErrorState(null);
      setDetailLoading(false);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setDetailState(null);
    setDetailErrorState(null);
    setDetailLoading(true);
    testRunReportsApi.scenario(projectId, runId, selectedScenarioId, { build: overviewBuild, generation: activeGeneration }, { signal: controller.signal })
      .then((response) => { if (active) setDetailState({ key: detailRequestKey, data: response.data }); })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setDetailErrorState({ key: detailRequestKey, message: error instanceof Error ? error.message : 'Scenario evidence could not be loaded.' });
        }
      })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeGeneration, canLoadGenerationEvidence, detailRequestKey, invalidBuild, overviewBuild, overviewError, overviewLoading, projectId, runId, selectedScenarioId]);

  const toggleOutcome = (outcome: AllureOutcome) => {
    changeQuery((params) => {
      const next = params.getAll('outcome').filter(isAllureOutcome);
      const values = next.includes(outcome) ? next.filter((value) => value !== outcome) : [...next, outcome];
      params.delete('outcome');
      values.forEach((value) => params.append('outcome', value));
      params.delete('page');
      params.delete('scenario');
    });
  };

  const toggleTag = (tag: string) => {
    changeQuery((params) => {
      const current = params.getAll('tags');
      const values = current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag];
      params.delete('tags');
      values.forEach((value) => params.append('tags', value));
      params.delete('page');
      params.delete('scenario');
    });
  };

  const selectSuite = (suite: string) => changeQuery((params) => {
    if (suite) params.set('suite', suite);
    else params.delete('suite');
    params.delete('page');
    params.delete('scenario');
  });

  const updateSort = (value: 'name' | 'outcome' | 'duration') => changeQuery((params) => {
    if (value === 'name') params.delete('sort');
    else params.set('sort', value);
    params.delete('page');
    params.delete('scenario');
  });

  const clearFilters = () => changeQuery((params) => {
    for (const key of ['q', 'outcome', 'tags', 'suite', 'sort', 'page', 'scenario']) params.delete(key);
  });

  const selectBuild = (build: number) => {
    if (build === overviewBuild) return;
    changeQuery((params) => {
      for (const key of Array.from(params.keys())) params.delete(key);
      params.set('build', String(build));
    });
  };

  const selectGeneration = (generation: string) => changeQuery((params) => {
    for (const key of ['scenario', 'q', 'outcome', 'tags', 'suite', 'sort', 'page']) params.delete(key);
    params.set('generation', generation);
  });

  const requestRegeneration = async () => {
    if (!overview || overviewBuild == null) return;
    setRegenerating(true);
    setRegenerationMessage(null);
    setRegenerationError(null);
    try {
      await testRunReportsApi.regenerate(projectId, runId, {
        build: overviewBuild,
        generation: overview.status === 'ready' ? overview.generation ?? undefined : overview.previousGeneration ?? undefined,
      });
      setRegenerationMessage('Report regeneration was requested. This page will update as the new generation progresses.');
      setReloadVersion((version) => version + 1);
    } catch (error) {
      setRegenerationError(error instanceof Error ? error.message : 'Report regeneration could not be requested.');
    } finally {
      setRegenerating(false);
    }
  };

  const isReportLoading = overviewLoading && !overview;
  const summaryDurationLabel = formatDuration(overview?.summary.scenarioDurationMs);
  const reportSpanLabel = formatDuration(overview?.summary.durationMs);
  const elapsedWindow = overview?.startedAt && overview.finishedAt
    ? `${formatTimestamp(overview.startedAt)} – ${formatTimestamp(overview.finishedAt)}`
    : null;
  const workflowHref = overview?.githubWorkflowUrl ? safeExternalHref(overview.githubWorkflowUrl) : null;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <Link href={`/projects/${projectId}/test-runs`} className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
        <span aria-hidden="true">←</span> Test runs
      </Link>

      {runLoading ? (
        <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6 text-sm text-[var(--muted-foreground)]" role="status">Loading test run…</div>
      ) : runError || !run ? (
        <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
          <p className="text-sm text-[var(--destructive)]" role="alert">{runError ?? 'Test run not found.'}</p>
        </div>
      ) : (
        <>
          <header className="space-y-4">
            <div>
              <h1 className="break-words text-2xl font-semibold text-[var(--ink)]">{run.name}</h1>
              {run.description && <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted-foreground)]">{run.description}</p>}
            </div>
            <TestRunPageTabs projectId={projectId} runId={runId} showSettings={run.executionMode === 'automated'} />
          </header>

          <ReportBuildHistory
            runId={runId}
            currentExecutionId={run.currentExecutionId ?? null}
            selectedBuild={overviewBuild}
            onSelect={selectBuild}
          />

          {invalidBuild ? (
            <section className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-5" role="alert">
              <h2 className="text-base font-semibold text-[var(--semantic-error)]">Invalid build number</h2>
              <p className="mt-1 text-sm text-[var(--body)]">Use one positive whole number in the <code className="font-[var(--font-code)]">build</code> query parameter.</p>
            </section>
          ) : overviewError ? (
            <section className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-5" role="alert">
              <h2 className="text-base font-semibold text-[var(--semantic-error)]">Report unavailable</h2>
              <p className="mt-1 break-words text-sm text-[var(--body)]">{overviewError}</p>
            </section>
          ) : waitingForBuild ? (
            <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-5" role="status">
              <h2 className="text-base font-semibold text-[var(--ink)]">Waiting for an execution build</h2>
              <p className="mt-1 text-sm text-[var(--muted-foreground)]">This run has no available build yet. The page will check again automatically.</p>
            </section>
          ) : isReportLoading ? (
            <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6 text-sm text-[var(--muted-foreground)]" role="status">Loading native report…</div>
          ) : overview ? (
            <>
              <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-[var(--ink)]">Build #{overview.build}</h2>
                      <span className={`rounded-[var(--rounded-pill)] px-2.5 py-1 text-xs font-medium ${overview.status === 'ready' ? 'bg-[var(--semantic-success)]/10 text-[var(--semantic-success)]' : overview.status === 'failed' ? 'bg-[var(--semantic-error)]/10 text-[var(--semantic-error)]' : 'bg-[var(--surface-strong)] text-[var(--body)]'}`}>
                        {overview.status === 'unavailable' ? 'Unavailable' : overview.status[0].toUpperCase() + overview.status.slice(1)}
                      </span>
                      {isPreviousEvidence && <span className="rounded-[var(--rounded-pill)] bg-[var(--semantic-warning)]/15 px-2.5 py-1 text-xs text-[var(--ink)]">Previous evidence</span>}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)]">
                      {overview.workflowName && <span>Workflow: {overview.workflowName}</span>}
                      {overview.branch && <span>Branch: <span className="font-[var(--font-code)]">{overview.branch}</span></span>}
                      {overview.commit && <span>Commit: <span className="font-[var(--font-code)]">{overview.commit.slice(0, 12)}</span></span>}
                      {elapsedWindow && <span>Execution window: {elapsedWindow}</span>}
                      {overview.startedAt && !overview.finishedAt && <span>Started: {formatTimestamp(overview.startedAt)}</span>}
                      {overview.githubWorkflowUrl && (workflowHref ? <a href={workflowHref} target="_blank" rel="noreferrer" className="text-[var(--accent)] hover:underline">Open workflow</a> : <span className="text-[var(--muted-foreground)]">Workflow link unavailable</span>)}
                    </div>
                    {displayReason(overview.reason) && <p className="mt-3 text-sm text-[var(--body)]">{displayReason(overview.reason)}</p>}
                  </div>
                  {overview.canRegenerate && (
                    <Button type="button" variant="outline" onClick={() => void requestRegeneration()} disabled={regenerating}>
                      {regenerating ? 'Requesting…' : 'Regenerate report'}
                    </Button>
                  )}
                </div>
                {overview.previousGeneration && overview.previousGeneration !== activeGeneration && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
                    <p className="text-sm text-[var(--body)]">A previous published report is available for this build.</p>
                    <button type="button" onClick={() => selectGeneration(overview.previousGeneration!)} className="text-xs font-medium text-[var(--accent)] hover:underline">View previous evidence</button>
                  </div>
                )}
                {activeGeneration && overview.generation && activeGeneration !== overview.generation && (
                  <div className="mt-3">
                    <button type="button" onClick={() => selectGeneration(overview.generation!)} className="text-xs font-medium text-[var(--accent)] hover:underline">Return to current report generation</button>
                  </div>
                )}
              </section>

              <ProgressNotice overview={overview} />
              {pollWarning && <p role="status" className="rounded-[var(--rounded-md)] bg-[var(--semantic-warning)]/15 px-3 py-2 text-sm text-[var(--ink)]">The report is still available. Refresh is retrying: {pollWarning}</p>}

              {overview.status === 'failed' && (
                <section className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-4">
                  <h2 className="text-sm font-semibold text-[var(--semantic-error)]">Report generation failed</h2>
                  <p className="mt-1 text-sm text-[var(--body)]">{displayReason(overview.reason) ?? 'The report could not be generated for this build.'}</p>
                </section>
              )}

              {regenerationMessage && <p role="status" className="rounded-[var(--rounded-md)] bg-[var(--semantic-success)]/10 px-3 py-2 text-sm text-[var(--semantic-success)]">{regenerationMessage}</p>}
              {regenerationError && <p role="alert" className="rounded-[var(--rounded-md)] bg-[var(--semantic-error)]/10 px-3 py-2 text-sm text-[var(--destructive)]">{regenerationError}</p>}

              {isPreviousEvidence && activeGeneration && (
                <section aria-label="Previous report evidence" className="rounded-[var(--rounded-lg)] border border-[var(--semantic-warning)]/30 bg-[var(--semantic-warning)]/10 p-4" role="status">
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Previous report evidence</h2>
                  <p className="mt-1 text-sm text-[var(--body)]">
                    These scenarios are pinned to a previously published generation. The current build is {overview.status}; its summary totals are not shown as metrics for this evidence.
                  </p>
                </section>
              )}

              {hasCurrentSummary && (
                <>
                  <section aria-label="Report summary" className="space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="text-base font-semibold text-[var(--ink)]">Final scenario outcomes</h2>
                      <span className="text-xs text-[var(--muted-foreground)]">Outcome totals use each scenario group’s final result.</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                      {REPORT_OUTCOMES.map((outcome) => (
                        <OutcomeCard key={outcome} outcome={outcome} count={overview.summary.byOutcome[outcome] ?? 0} active={selectedOutcomes.includes(outcome)} onClick={() => toggleOutcome(outcome)} />
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
                        <p className="text-xs text-[var(--muted-foreground)]">Scenario groups</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">{overview.summary.total.toLocaleString()}</p>
                      </div>
                      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
                        <p className="text-xs text-[var(--muted-foreground)]">Raw result attempts</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">{overview.summary.attempts.toLocaleString()}</p>
                      </div>
                      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
                        <p className="text-xs text-[var(--muted-foreground)]">Muted · summed scenario duration</p>
                        <p className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink)]">{overview.summary.muted.toLocaleString()} <span className="text-sm font-normal text-[var(--muted-foreground)]">· {summaryDurationLabel}</span></p>
                      </div>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">Report elapsed span: {reportSpanLabel}. Summed scenario durations can overlap when jobs run in parallel.</p>
                  </section>

                  {overview.summary.total === 0 && (
                    <section className="rounded-[var(--rounded-lg)] border border-dashed border-[var(--hairline-strong)] bg-[var(--surface-card)] p-6 text-center">
                      <h2 className="text-base font-semibold text-[var(--ink)]">No Allure scenarios in this report</h2>
                      <p className="mt-1 text-sm text-[var(--muted-foreground)]">The report generation is ready, but it contains no scenario results.</p>
                    </section>
                  )}

                </>
              )}

              {showScenarioEvidence && (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <div className="min-w-0">
                    {scenarioError ? (
                      <section className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-4" role="alert">
                        <h2 className="text-sm font-semibold text-[var(--semantic-error)]">Scenarios could not be loaded</h2>
                        <p className="mt-1 break-words text-sm text-[var(--body)]">{scenarioError}</p>
                      </section>
                    ) : (
                      <ReportScenarioExplorer
                        result={scenarioPage}
                        query={queryDraft}
                        selectedOutcomes={selectedOutcomes}
                        selectedTags={selectedTags}
                        selectedSuite={selectedSuite}
                        selectedScenarioId={selectedScenarioId}
                        sort={sort}
                        suites={overview.suites}
                        tags={overview.tags}
                        onQueryChange={setQueryDraft}
                        onToggleOutcome={toggleOutcome}
                        onToggleTag={toggleTag}
                        onSuiteChange={selectSuite}
                        onSortChange={updateSort}
                        onSelectScenario={(scenario) => changeQuery((params) => params.set('scenario', scenario.id))}
                        onClearFilters={clearFilters}
                        onPageChange={(page) => changeQuery((params) => {
                          if (page <= 1) params.delete('page');
                          else params.set('page', String(page));
                        })}
                      />
                    )}
                    {scenarioLoading && !scenarioPage && <p className="mt-2 text-xs text-[var(--muted-foreground)]" role="status">Loading report scenarios…</p>}
                  </div>
                  <div className="min-w-0">
                    {detailError ? (
                      <section className="rounded-[var(--rounded-lg)] border border-[var(--semantic-error)]/30 bg-[var(--semantic-error)]/5 p-4" role="alert">
                        <h2 className="text-sm font-semibold text-[var(--semantic-error)]">Scenario evidence unavailable</h2>
                        <p className="mt-1 break-words text-sm text-[var(--body)]">{detailError}</p>
                        <button type="button" onClick={() => changeQuery((params) => params.delete('scenario'))} className="mt-3 text-xs font-medium text-[var(--accent)] hover:underline">Close evidence</button>
                      </section>
                    ) : detailLoading ? (
                      <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6 text-sm text-[var(--muted-foreground)]" role="status">Loading scenario evidence…</section>
                    ) : (
                      <ReportScenarioDetailPanel
                        detail={detail}
                        projectId={projectId}
                        runId={runId}
                        build={overview.build}
                        generation={activeGeneration!}
                        isPreviousEvidence={isPreviousEvidence}
                        onClose={() => changeQuery((params) => params.delete('scenario'))}
                      />
                    )}
                  </div>
                </div>
              )}

              {overview.status === 'unavailable' && (
                <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-6">
                  <h2 className="text-base font-semibold text-[var(--ink)]">Native report unavailable</h2>
                  <p className="mt-2 text-sm text-[var(--body)]">{displayReason(overview.reason) ?? 'No native Allure report is available for this execution.'}</p>
                  {overview.previousGeneration && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Previous report evidence is retained for this build.</p>}
                </section>
              )}

              {overview.diagnostics.length > 0 && (
                <details className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)] p-3">
                  <summary className="cursor-pointer text-xs font-medium text-[var(--body)]">Report notes ({overview.diagnostics.length})</summary>
                  <ul className="mt-3 list-inside list-disc space-y-1 text-xs text-[var(--muted-foreground)]">
                    {overview.diagnostics.map((diagnostic, index) => <li key={`${index}-${diagnostic}`}>{displayReportDiagnostic(diagnostic)}</li>)}
                  </ul>
                </details>
              )}
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
