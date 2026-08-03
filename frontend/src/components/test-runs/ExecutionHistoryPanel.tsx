'use client';

import { useCallback, useEffect, useState } from 'react';
import type { TestRunExecution } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';

const RUN_STATUS_DOT: Record<string, string> = {
  not_started: 'bg-[var(--muted-foreground)]',
  in_progress: 'bg-[#9fbbe0]',
  created:     'bg-[var(--muted-foreground)]',
  pending:     'bg-[#c08532]',
  running:     'bg-[#9fbbe0]',
  ingesting:   'bg-[#9fbbe0]',
  partial:     'bg-[#c08532]',
  timed_out:   'bg-[#f54e00]',
  failed:      'bg-[#cf2d56]',
  completed:   'bg-[#1f8a65]',
};

const TRIGGER_LABELS: Record<string, string> = {
  manual: 'Manual',
  bamboo: 'Bamboo',
  github: 'GitHub',
};

export default function ExecutionHistoryPanel({
  runId,
  currentExecutionId,
  selectedExecutionId,
  refreshToken = 0,
  onSelect,
}: {
  runId: number;
  currentExecutionId: number | null;
  selectedExecutionId: number | null;
  /** Bump to force a refetch (e.g. after a new execution starts). */
  refreshToken?: number;
  onSelect: (execution: TestRunExecution) => void;
}) {
  const [executions, setExecutions] = useState<TestRunExecution[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPage = useCallback(async (nextPage: number, append: boolean) => {
    try {
      const res = await testRunsApi.listExecutions(runId, { page: nextPage, limit: 5 });
      setExecutions((prev) => (append ? [...prev, ...res.data] : res.data));
      setPage(res.meta.page);
      setPages(res.meta.pages);
    } catch {
      // history is auxiliary; ignore load errors silently like TestRunsPanel
    } finally {
      setLoaded(true);
    }
  }, [runId]);

  useEffect(() => {
    fetchPage(1, false);
  }, [fetchPage, refreshToken]);

  const handleShowOlder = async () => {
    setLoadingMore(true);
    await fetchPage(page + 1, true);
    setLoadingMore(false);
  };

  // A single build is not history worth showing.
  if (loaded && executions.length <= 1) return null;

  return (
    <div className="flex flex-col gap-2" data-testid="execution-history-panel">
      <h2 className="text-sm font-semibold text-[var(--foreground)]">Execution Builds</h2>
      <div className="rounded-lg border border-[var(--border)] overflow-hidden">
        {!loaded ? (
          <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">Loading…</p>
        ) : (
          executions.map((execution) => {
            const dotClass = RUN_STATUS_DOT[execution.status] ?? 'bg-[var(--muted-foreground)]';
            const isSelected = execution.id === selectedExecutionId;
            const isCurrent = execution.id === currentExecutionId;
            const summary = execution.summary;
            return (
              <button
                key={execution.id}
                type="button"
                onClick={() => onSelect(execution)}
                className={`flex w-full items-center gap-3 px-4 py-2.5 border-b last:border-b-0 border-[var(--border)] text-left transition-colors ${
                  isSelected ? 'bg-[var(--surface-300)]' : 'hover:bg-[var(--surface-200)]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                <span className="text-sm font-medium text-[var(--foreground)] shrink-0">
                  Execution #{execution.executionIndex}
                </span>
                {isCurrent && (
                  <span className="text-[10px] font-medium uppercase tracking-wide rounded-full bg-[var(--surface-400)] px-1.5 py-0.5 text-[var(--muted-foreground)] shrink-0">
                    current
                  </span>
                )}
                <span className="text-xs text-[var(--muted-foreground)] shrink-0">
                  {TRIGGER_LABELS[execution.trigger] ?? execution.trigger}
                </span>
                {execution.bambooBuild?.buildNumber && (
                  <span className="text-xs text-[var(--muted-foreground)] shrink-0">
                    Bamboo #{execution.bambooBuild.buildNumber}
                  </span>
                )}
                <span className="flex-1" />
                {summary && (
                  <span className="text-xs text-[var(--muted-foreground)] shrink-0">
                    {summary.executed}/{summary.total} executed
                    {summary.byExecutionStatus.passed ? ` · ${summary.byExecutionStatus.passed} passed` : ''}
                    {summary.byExecutionStatus.failed ? ` · ${summary.byExecutionStatus.failed} failed` : ''}
                  </span>
                )}
                <span className="text-xs text-[var(--muted-foreground)] shrink-0">
                  {new Date(execution.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                </span>
              </button>
            );
          })
        )}
        {loaded && page < pages && (
          <button
            type="button"
            onClick={handleShowOlder}
            disabled={loadingMore}
            className="w-full px-4 py-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-200)] transition-colors"
          >
            {loadingMore ? 'Loading…' : 'Show older'}
          </button>
        )}
      </div>
    </div>
  );
}
