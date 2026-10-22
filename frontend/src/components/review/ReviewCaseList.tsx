'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { ReviewCaseResponse, ReviewPromotionResult, ReviewQueue } from '@/types';
import { reviewApi } from '@/lib/api/review';
import { readReviewQuery, reviewQueryString, REVIEW_PAGE_SIZE, type ReviewListQuery } from '@/lib/review-query';
import { useHasScope } from '@/lib/useProjectScope';
import { Scope } from '@/lib/scopes';
import { useAppStore } from '@/store';
import { cn } from '@/lib/cn';
import Button from '@/components/ui/Button';
import TestCaseFilterCard from '@/components/test-cases/TestCaseFilterCard';
import TestCaseFilterPanel from '@/components/test-cases/TestCaseFilterPanel';
import { EMPTY_FILTER, isFilterEmpty, type TestCaseFilterValue } from '@/components/test-cases/hooks/useTestCaseFilter';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import TestRunPageTabs from '@/components/test-runs/TestRunPageTabs';
import ReviewCaseRow from './ReviewCaseRow';

type ReviewCaseListProps = { projectId: number; queue?: ReviewQueue; runId?: number };

function ReviewCaseListContent({ projectId, queue = 'stale', runId }: ReviewCaseListProps) {
  const refreshSplitView = useAppStore((state) => state.refreshSplitView);
  const canWrite = useHasScope(Scope.WRITE_TEST_CASES);
  const canReadCases = useHasScope(Scope.READ_TEST_CASES);
  const canReadRuns = useHasScope(Scope.READ_TEST_RUNS);
  const editable = queue === 'stale' && canWrite && canReadCases && canReadRuns;
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const queryString = params.toString();
  const query = useMemo(() => readReviewQuery(new URLSearchParams(queryString)), [queryString]);
  const [draft, setDraft] = useState<TestCaseFilterValue>(query);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState<ReviewCaseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [outcomes, setOutcomes] = useState<ReviewPromotionResult[]>([]);
  const [promotionError, setPromotionError] = useState<string | null>(null);

  const changeQuery = useCallback((next: ReviewListQuery, replace = false) => {
    setSelected(new Set());
    const href = `${pathname}${reviewQueryString(queryString, next)}`;
    if (replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }, [pathname, queryString, router]);

  useEffect(() => {
    setDraft(query);
    setSelected(new Set());
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const { coverage, ...filters } = query;
    const requestQuery = { ...filters, automationTestCoverage: coverage, limit: REVIEW_PAGE_SIZE };
    const request = runId === undefined ? reviewApi.list(projectId, queue, requestQuery, controller.signal) : reviewApi.run(projectId, runId, requestQuery, controller.signal);
    request.then((value) => {
      if (controller.signal.aborted) return;
      if (query.page > Math.max(1, value.meta.pages)) {
        changeQuery({ ...query, page: Math.max(1, value.meta.pages) }, true);
        return;
      }
      setResponse(value);
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) { setResponse(null); setError(err instanceof Error ? err.message : 'Could not load review cases.'); }
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, queue, runId, query, refresh, changeQuery]);

  function applyFilters() {
    if (loading || busy) return;
    const next = { ...draft, q: draft.q.trim().slice(0, 200), page: 1 };
    setDraft(next);
    if (reviewQueryString('', next) === reviewQueryString('', query)) {
      setSelected(new Set());
      setRefresh((value) => value + 1);
    } else changeQuery(next);
  }

  function recordOutcomes(results: ReviewPromotionResult[]) {
    // Retain other unresolved cases when retrying a subset or promoting a new
    // selection. A retry replaces only the IDs whose outcomes it confirms.
    setOutcomes((previous) => {
      const byId = new Map(previous.map((result) => [result.id, result]));
      for (const result of results) byId.set(result.id, result);
      return [...byId.values()];
    });
  }

  async function promote(ids: number[]) {
    if (busy || !editable || !ids.length) return;
    setBusy(true);
    setPromotionError(null);
    try {
      const result = runId === undefined
        ? await reviewApi.promote(projectId, ids)
        : await reviewApi.promoteRun(projectId, runId, ids);
      recordOutcomes(result.data.results);
      refreshSplitView(ids);
      setSelected(new Set());
      setRefresh((value) => value + 1);
    } catch (err) {
      // A lost response may hide a committed write. Retry revalidates each case.
      recordOutcomes(ids.map((id) => ({ id, status: 'failed', reason: 'No confirmed result. Retry to recheck eligibility.' })));
      setSelected(new Set());
      setPromotionError(err instanceof Error ? err.message : 'Promotion failed.');
      refreshSplitView(ids);
      setRefresh((value) => value + 1);
    } finally { setBusy(false); }
  }

  const rows = response?.data ?? [];
  const rangeStart = rows.length ? (query.page - 1) * REVIEW_PAGE_SIZE + 1 : 0;
  const rangeEnd = rows.length ? rangeStart + rows.length - 1 : 0;
  const failed = outcomes.filter((outcome) => outcome.status === 'failed');
  const unresolved = outcomes.filter((outcome) => outcome.status !== 'success');
  const emptyDescription = runId !== undefined
    ? response?.run?.executionMode === 'manual'
      ? "No source cases in this run's current execution have stale coverage."
      : "No source cases in this run's saved next-execution configuration have stale coverage."
    : queue === 'stale'
      ? 'No stale source cases are configured in an automated run in this project.'
      : 'A case appears here only when configured in two or more measured automated runs.';
  return <section className="flex flex-col gap-5 text-[var(--foreground)]" aria-label="Review cases" aria-busy={loading || busy}>
    {runId !== undefined && <header className="flex flex-col gap-4">
      <Link className="text-sm text-[var(--accent)] hover:underline" href={`/projects/${projectId}/test-runs`}>← Test Runs</Link>
      <h1 className="text-2xl font-semibold">{response?.run?.name ?? 'Test run review'}</h1>
      {response?.run && <Suspense><TestRunPageTabs projectId={projectId} runId={runId} showSettings={response.run.executionMode === 'automated'} /></Suspense>}
    </header>}
    <p className="text-sm text-[var(--muted-foreground)]">
      {runId !== undefined
        ? 'Current stale source cases in this run. Automated runs use saved configuration; manual runs use current execution membership. Promotion updates source coverage only, not execution results or history.'
        : queue === 'stale'
          ? 'Stale source cases configured in at least one automated run, measured or unmeasured. Promotion is an explicit coverage decision.'
          : 'Source cases configured in more than one measured automated run, regardless of coverage, branches, or outline-row subsets.'}
    </p>
    {queue === 'multiple-measured-runs' && <Link className="text-sm text-[var(--accent)] hover:underline" href={`/projects/${projectId}/settings/automation-reporting`}>Measurement settings</Link>}
    <fieldset disabled={busy} aria-label="Search and filter review cases" className="min-w-0">
      <TestCaseFilterCard>
        <TestCaseFilterPanel projectId={projectId} draft={draft} onDraftChange={setDraft} onApply={applyFilters}
          onClear={() => { setDraft(EMPTY_FILTER); changeQuery({ ...EMPTY_FILTER, page: 1 }); }}
          isApplied={!isFilterEmpty(query) || !isFilterEmpty(draft)} loading={loading || busy}
          emptySearchTitle="Search all eligible cases in this review" />
      </TestCaseFilterCard>
    </fieldset>
    {(outcomes.length > 0 || promotionError) && <Alert role="status">
      <AlertTitle>Promotion results</AlertTitle>
      <AlertDescription>
        <p>{outcomes.filter((outcome) => outcome.status === 'success').length} promoted · {outcomes.filter((outcome) => outcome.status === 'skipped').length} skipped · {failed.length} failed</p>
        {promotionError && <p>{promotionError}</p>}
        {unresolved.length > 0 && <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">{unresolved.map((outcome) => <li key={outcome.id}><Link href={`/projects/${projectId}/test-cases/${outcome.id}`}>Case #{outcome.id}</Link>: {outcome.reason}</li>)}</ul>}
      </AlertDescription>
      {editable && failed.length > 0 && <Button variant="outline" disabled={busy} onClick={() => void promote(failed.map((outcome) => outcome.id))}>Retry {failed.length} failed cases</Button>}
    </Alert>}
    {error && <Alert variant="destructive"><AlertTitle>Could not load review cases</AlertTitle><AlertDescription>{error}</AlertDescription><Button variant="outline" onClick={() => setRefresh((value) => value + 1)}>Retry</Button></Alert>}
    {loading ? <div className="flex items-center justify-center gap-2 py-12" role="status"><Spinner /> Loading review cases…</div> : !error && <>
      {editable && rows.length > 0 && <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={busy} checked={rows.length > 0 && rows.every((tc) => selected.has(tc.id))}
          ref={(node) => { if (node) node.indeterminate = selected.size > 0 && !rows.every((tc) => selected.has(tc.id)); }}
          onChange={(event) => setSelected(event.target.checked ? new Set(rows.map((tc) => tc.id)) : new Set())} />Select this page</label>
        <span role="status" className="text-sm">{selected.size} selected</span>
        <Button variant="cta" disabled={busy || selected.size === 0} onClick={() => void promote([...selected])}>{busy ? 'Promoting…' : 'Promote selected to Auto'}</Button>
        <p className="w-full text-xs text-[var(--muted-foreground)]">Selection applies only to this page and clears when changing page, search, or filters.</p>
      </div>}
      {rows.length === 0 ? <EmptyState
        title={!isFilterEmpty(query) ? 'No matching cases' : response?.measuredRunCount === 0 ? 'No measured automated runs' : queue === 'stale' ? 'No stale cases to review' : 'No cases in multiple measured runs'}
        description={!isFilterEmpty(query) ? 'Try a different search or clear the filters.' : emptyDescription}
      /> : <div className="overflow-x-auto rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)]">
        <table className={cn('w-full table-fixed text-left', runId === undefined && 'min-w-[720px]')}>
          <caption className="sr-only">Review source test cases</caption>
          <thead className="bg-[var(--canvas-soft)] text-xs text-[var(--muted-foreground)]"><tr>
            {editable && <th scope="col" className="w-10 px-3 py-2"><span className="sr-only">Selection</span></th>}
            <th scope="col" className="px-3 py-2 font-medium">Case</th>
            <th scope="col" className="w-28 px-3 py-2 font-medium">Coverage</th>
            {runId === undefined && <th scope="col" className="w-48 px-3 py-2 font-medium">Affected runs</th>}
            {editable && <th scope="col" className="w-40 px-3 py-2 font-medium text-right">Action</th>}
          </tr></thead>
          <tbody>{rows.map((tc) => <ReviewCaseRow key={`${tc.id}:${refresh}`} projectId={projectId} queue={queue} tc={tc}
            showRuns={runId === undefined} editable={editable} selected={selected.has(tc.id)} busy={busy}
            onSelect={(checked) => setSelected((old) => { const next = new Set(old); if (checked) next.add(tc.id); else next.delete(tc.id); return next; })}
            onPromote={() => void promote([tc.id])} />)}</tbody>
        </table>
      </div>}
      {response && <nav aria-label="Review pagination" className="flex flex-wrap items-center gap-3">
        <span className="text-sm">{response.meta.total === 0 ? '0 cases' : `${rangeStart}–${rangeEnd} of ${response.meta.total} ${response.meta.total === 1 ? 'case' : 'cases'}`}</span>
        <Button variant="outline" disabled={busy || query.page <= 1} onClick={() => changeQuery({ ...query, page: query.page - 1 })}>Previous</Button>
        <Button variant="outline" disabled={busy || query.page >= response.meta.pages} onClick={() => changeQuery({ ...query, page: query.page + 1 })}>Next</Button>
      </nav>}
    </>}
  </section>;
}

export default function ReviewCaseList(props: ReviewCaseListProps) {
  return <Suspense fallback={<div role="status" className="py-12 text-center">Loading review cases…</div>}>
    <ReviewCaseListContent key={`${props.projectId}:${props.queue ?? 'stale'}:${props.runId ?? 'workspace'}`} {...props} />
  </Suspense>;
}
