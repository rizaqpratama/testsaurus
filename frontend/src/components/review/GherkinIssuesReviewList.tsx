'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { testCasesApi, type TestCaseGherkinIssue } from '@/lib/api/test-cases';
import { readReviewQuery, reviewQueryString, REVIEW_PAGE_SIZE, type ReviewListQuery } from '@/lib/review-query';
import TestCaseFilterCard from '@/components/test-cases/TestCaseFilterCard';
import TestCaseFilterPanel from '@/components/test-cases/TestCaseFilterPanel';
import { EMPTY_FILTER, isFilterEmpty, type TestCaseFilterValue } from '@/components/test-cases/hooks/useTestCaseFilter';
import Button from '@/components/ui/Button';
import EmptyState from '@/components/ui/EmptyState';
import Spinner from '@/components/ui/Spinner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

function GherkinIssuesReviewListContent({ projectId }: { projectId: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const queryString = params.toString();
  const query = useMemo(() => readReviewQuery(new URLSearchParams(queryString)), [queryString]);
  const [draft, setDraft] = useState<TestCaseFilterValue>(query);
  const [rows, setRows] = useState<TestCaseGherkinIssue[]>([]);
  const [meta, setMeta] = useState<{ page: number; limit: number; total: number; pages: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    setDraft(query);
  }, [query]);

  const changeQuery = useCallback(
    (next: ReviewListQuery, replace = false) => {
      const href = `${pathname}${reviewQueryString(queryString, next)}`;
      if (replace) router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [pathname, queryString, router],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const { coverage, ...filters } = query;
    const requestQuery = {
      ...filters,
      automationTestCoverage: coverage,
      page: query.page,
      limit: REVIEW_PAGE_SIZE,
    };
    testCasesApi
      .listGherkinIssues(projectId, requestQuery, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        const pages = res.meta.pages ?? 1;
        if (query.page > Math.max(1, pages)) {
          changeQuery({ ...query, page: Math.max(1, pages) }, true);
          return;
        }
        setRows(res.data);
        setMeta({
          page: res.meta.page ?? query.page,
          limit: res.meta.limit ?? REVIEW_PAGE_SIZE,
          total: res.meta.total ?? res.data.length,
          pages,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setRows([]);
        setMeta(null);
        setError(err instanceof Error ? err.message : 'Could not load invalid Gherkin cases.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [projectId, query, refresh, changeQuery]);

  function applyFilters() {
    if (loading) return;
    const next = { ...draft, q: draft.q.trim().slice(0, 200), page: 1 };
    setDraft(next);
    if (reviewQueryString('', next) === reviewQueryString('', query)) setRefresh((v) => v + 1);
    else changeQuery(next);
  }

  const rangeStart = rows.length && meta ? (meta.page - 1) * meta.limit + 1 : 0;
  const rangeEnd = rows.length && meta ? rangeStart + rows.length - 1 : 0;

  return (
    <section className="flex flex-col gap-5 text-[var(--foreground)]" aria-label="Invalid Gherkin review" aria-busy={loading}>
      <p className="text-sm text-[var(--muted-foreground)]">
        Source cases whose Gherkin content fails validation. Fix content before adding cases to runs; metadata-only edits
        remain allowed.
      </p>

      <fieldset disabled={loading} aria-label="Search and filter invalid Gherkin cases" className="min-w-0">
        <TestCaseFilterCard>
          <TestCaseFilterPanel
            projectId={projectId}
            draft={draft}
            onDraftChange={setDraft}
            onApply={applyFilters}
            onClear={() => {
              setDraft(EMPTY_FILTER);
              changeQuery({ ...EMPTY_FILTER, page: 1 });
            }}
            isApplied={!isFilterEmpty(query) || !isFilterEmpty(draft)}
            loading={loading}
            emptySearchTitle="Search all cases with invalid Gherkin in this review"
          />
        </TestCaseFilterCard>
      </fieldset>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load invalid Gherkin cases</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          <Button variant="outline" onClick={() => setRefresh((v) => v + 1)}>
            Retry
          </Button>
        </Alert>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12" role="status">
          <Spinner /> Loading invalid Gherkin cases…
        </div>
      ) : (
        !error && (
          <>
            {rows.length === 0 ? (
              <EmptyState
                title={!isFilterEmpty(query) ? 'No matching cases' : 'No invalid Gherkin'}
                description={
                  !isFilterEmpty(query)
                    ? 'Try a different search or clear the filters.'
                    : 'All non-embedded test cases in this project pass Gherkin validation.'
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)]">
                <table className="w-full min-w-[640px] table-fixed text-left">
                  <caption className="sr-only">Test cases with invalid Gherkin</caption>
                  <thead className="bg-[var(--canvas-soft)] text-xs text-[var(--muted-foreground)]">
                    <tr>
                      <th scope="col" className="w-[40%] px-3 py-2 font-medium">
                        Case
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Validation message
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((issue) => (
                      <tr key={issue.testCaseId} className="border-t border-[var(--hairline)] align-top">
                        <td className="px-3 py-3 text-sm">
                          <Link
                            href={`/projects/${projectId}/test-cases/${issue.testCaseId}`}
                            className="font-medium text-[var(--accent)] hover:underline"
                          >
                            {issue.refId ?? `TC-${issue.testCaseId}`}
                          </Link>
                          <p className="mt-0.5 text-[var(--muted-foreground)]">{issue.title}</p>
                        </td>
                        <td className="px-3 py-3 text-sm text-[var(--destructive)]">{issue.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {meta && (
              <nav aria-label="Invalid Gherkin pagination" className="flex flex-wrap items-center gap-3">
                <span className="text-sm">
                  {meta.total === 0 ? '0 cases' : `${rangeStart}–${rangeEnd} of ${meta.total} ${meta.total === 1 ? 'case' : 'cases'}`}
                </span>
                <Button
                  variant="outline"
                  disabled={loading || query.page <= 1}
                  onClick={() => changeQuery({ ...query, page: query.page - 1 })}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  disabled={loading || query.page >= meta.pages}
                  onClick={() => changeQuery({ ...query, page: query.page + 1 })}
                >
                  Next
                </Button>
              </nav>
            )}
          </>
        )
      )}
    </section>
  );
}

export default function GherkinIssuesReviewList({ projectId }: { projectId: number }) {
  return (
    <Suspense fallback={<div role="status" className="py-12 text-center">Loading invalid Gherkin cases…</div>}>
      <GherkinIssuesReviewListContent projectId={projectId} />
    </Suspense>
  );
}
