'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { testRunsApi } from '@/lib/api/test-runs';
import type { TestRunExecution } from '@/types';
import { formatTimestamp } from './ReportPrimitives';

const PAGE_SIZE = 5;

export default function ReportBuildHistory({
  runId,
  currentExecutionId,
  selectedBuild,
  onSelect,
}: {
  runId: number;
  currentExecutionId: number | null;
  selectedBuild: number | null;
  onSelect: (build: number) => void;
}) {
  const [executions, setExecutions] = useState<TestRunExecution[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const request = ++requestId.current;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      testRunsApi.listExecutions(runId, { page: 1, limit: PAGE_SIZE }),
      selectedBuild == null
        ? Promise.resolve(null)
        : testRunsApi.listExecutions(runId, { index: selectedBuild, page: 1, limit: 1 }).catch(() => null),
    ])
      .then(([recent, selected]) => {
        if (!active || requestId.current !== request) return;
        const unique = new Map<number, TestRunExecution>();
        for (const execution of [...recent.data, ...(selected?.data ?? [])]) unique.set(execution.id, execution);
        setExecutions([...unique.values()].sort((a, b) => b.executionIndex - a.executionIndex));
        setPage(recent.meta.page);
        setPages(recent.meta.pages);
      })
      .catch((cause: unknown) => {
        if (!active || requestId.current !== request) return;
        setError(cause instanceof Error ? cause.message : 'Execution history could not be loaded.');
      })
      .finally(() => {
        if (active && requestId.current === request) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [runId, selectedBuild]);

  const showOlder = useCallback(async () => {
    const nextPage = page + 1;
    const request = ++requestId.current;
    setLoadingOlder(true);
    try {
      const response = await testRunsApi.listExecutions(runId, { page: nextPage, limit: PAGE_SIZE });
      if (requestId.current !== request) return;
      setExecutions((previous) => {
        const unique = new Map(previous.map((execution) => [execution.id, execution]));
        for (const execution of response.data) unique.set(execution.id, execution);
        return [...unique.values()].sort((a, b) => b.executionIndex - a.executionIndex);
      });
      setPage(response.meta.page);
      setPages(response.meta.pages);
    } catch (cause) {
      if (requestId.current === request) {
        setError(cause instanceof Error ? cause.message : 'Older builds could not be loaded.');
      }
    } finally {
      if (requestId.current === request) setLoadingOlder(false);
    }
  }, [page, runId]);

  return (
    <section aria-label="Execution builds" className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--ink)]">Execution builds</h2>
        <p className="text-xs text-[var(--muted-foreground)]">Reports are scoped to one build.</p>
      </div>
      {loading ? (
        <p className="text-sm text-[var(--muted-foreground)]" role="status">Loading build history…</p>
      ) : error && executions.length === 0 ? (
        <p className="text-sm text-[var(--destructive)]" role="alert">{error}</p>
      ) : executions.length === 0 ? (
        <p className="text-sm text-[var(--muted-foreground)]">No executions are available for this run.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {executions.map((execution) => {
            const selected = execution.executionIndex === selectedBuild;
            const current = execution.id === currentExecutionId;
            return (
              <button
                key={execution.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(execution.executionIndex)}
                className={`min-h-10 rounded-[var(--rounded-md)] border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${selected
                  ? 'border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]'
                  : 'border-[var(--hairline-strong)] bg-[var(--surface-card)] text-[var(--ink)] hover:bg-[var(--canvas-soft)]'}`}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  Build #{execution.executionIndex}
                  {current && <span className={`rounded-[var(--rounded-pill)] px-2 py-0.5 text-[10px] uppercase tracking-wide ${selected ? 'bg-[var(--canvas)]/15' : 'bg-[var(--surface-strong)] text-[var(--muted-foreground)]'}`}>Current</span>}
                </span>
                <span className={`mt-1 block text-xs ${selected ? 'text-[var(--canvas)]/75' : 'text-[var(--muted-foreground)]'}`}>
                  {formatTimestamp(execution.startedAt ?? execution.createdAt)}
                </span>
              </button>
            );
          })}
          {page < pages && (
            <button
              type="button"
              onClick={() => void showOlder()}
              disabled={loadingOlder}
              className="min-h-10 rounded-[var(--rounded-md)] border border-dashed border-[var(--hairline-strong)] px-3 py-2 text-sm text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] disabled:opacity-60"
            >
              {loadingOlder ? 'Loading…' : 'Show older builds'}
            </button>
          )}
        </div>
      )}
      {error && executions.length > 0 && <p role="alert" className="mt-2 text-xs text-[var(--destructive)]">{error}</p>}
    </section>
  );
}
