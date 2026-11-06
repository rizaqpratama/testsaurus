'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { ReviewInvalidGherkinResponse } from '@/types';
import { reviewApi } from '@/lib/api/review';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import TestCaseRefTitle from '@/components/test-cases/TestCaseRefTitle';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const PAGE_SIZE = 100;

/**
 * Source cases that block this run's next execution because their Gherkin is invalid.
 * Independent from the stale-coverage queue above it.
 */
export default function RunInvalidGherkinPanel({ projectId, runId }: { projectId: number; runId: number }) {
  const openSplitView = useAppStore((state) => state.openSplitView);
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState<ReviewInvalidGherkinResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reviewApi.runInvalidGherkin(projectId, runId, { page, limit: PAGE_SIZE }, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        if (page > 1 && res.data.length === 0 && res.meta.pages > 0) setPage(res.meta.pages);
        else setResponse(res);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setResponse(null);
        setError(err instanceof Error ? err.message : 'Could not load invalid Gherkin cases.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [projectId, runId, page, refresh]);

  const reload = useCallback(() => setRefresh((v) => v + 1), []);
  const total = response?.meta.total ?? 0;

  return (
    <section id="invalid-gherkin" aria-label="Invalid Gherkin blocking next execution" aria-busy={loading}
      className="mt-8 flex scroll-mt-6 flex-col gap-3 text-[var(--foreground)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Invalid Gherkin</h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            Source cases in this run that block the next execution until their Gherkin is fixed, regardless of coverage status.
          </p>
        </div>
        <Button variant="outline" onClick={reload} disabled={loading}>Refresh</Button>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Could not load invalid Gherkin cases</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          <Button variant="outline" onClick={reload}>Retry</Button>
        </Alert>
      )}

      {loading && !response ? (
        <div className="flex items-center justify-center gap-2 py-8" role="status"><Spinner /> Loading invalid Gherkin cases…</div>
      ) : !error && response && (
        total === 0 ? (
          <p className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)] px-4 py-6 text-center text-sm text-[var(--muted-foreground)]" role="status">
            No invalid Gherkin. Gherkin validation will not block this run&apos;s next execution.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)]">
              <table className="w-full min-w-[640px] text-left">
                <caption className="sr-only">Cases with invalid Gherkin blocking this run</caption>
                <thead className="bg-[var(--canvas-soft)] text-xs text-[var(--muted-foreground)]">
                  <tr>
                    <th scope="col" className="w-[45%] min-w-[14rem] px-3 py-2 font-medium">Case</th>
                    <th scope="col" className="px-3 py-2 font-medium">Validation message</th>
                  </tr>
                </thead>
                <tbody>
                  {response.data.map((issue) => {
                    const reference = issue.refId ?? `#${issue.id}`;
                    return (
                      <tr key={issue.id} className="border-t border-[var(--hairline)] align-top hover:bg-[var(--canvas-soft)]">
                        <td className="px-3 py-3 text-sm">
                          <Link
                            href={`/projects/${projectId}/test-cases/${issue.id}`}
                            className="block min-w-0 hover:underline"
                            title={`${reference} — ${issue.title} · Open in Split View`}
                            onClick={(event) => {
                              if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                              event.preventDefault();
                              openSplitView(issue.id, projectId);
                            }}
                          >
                            <TestCaseRefTitle reference={reference} title={issue.title} titleLines="full" showTooltip={false}
                              referenceClassName="text-[var(--foreground)]" titleClassName="font-medium" />
                          </Link>
                        </td>
                        <td className="px-3 py-3 text-sm text-[var(--destructive)]">{issue.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <nav aria-label="Invalid Gherkin pagination" className="flex flex-wrap items-center gap-3">
              <span className="text-sm">{total} {total === 1 ? 'case' : 'cases'}</span>
              <Button variant="outline" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button variant="outline" disabled={loading || page >= response.meta.pages} onClick={() => setPage(page + 1)}>Next</Button>
            </nav>
          </>
        )
      )}
    </section>
  );
}
