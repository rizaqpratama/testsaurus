'use client';

import { useCallback, useEffect, useState } from 'react';
import { Circle, CheckCircle2, XCircle, AlertTriangle, ArrowRight } from 'lucide-react';
import { ACTIVE_GITHUB_BUILD_STATUSES } from '@testsaurus/shared';
import type { TestRunExecution, TestRunExecutionSummary } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';

const TRIGGER_LABELS: Record<string, string> = {
  manual: 'Manual',
  github: 'GitHub',
  legacy: 'Legacy automation',
  scheduled: 'Scheduled',
};

// Statuses where the build itself is still moving, regardless of item counts.
const IN_FLIGHT_STATUSES = new Set<string>(['in_progress', ...ACTIVE_GITHUB_BUILD_STATUSES]);

type Outcome = 'passed' | 'partial_failed' | 'failed' | 'execution_failed' | 'in_progress' | 'not_run' | 'drift';

const OUTCOME_CONFIG: Record<Outcome, {
  Icon: React.ComponentType<{ className?: string }>;
  className: string;
  label: string;
}> = {
  drift:        { Icon: AlertTriangle, className: 'text-[var(--destructive)]', label: 'Report results need reconciliation' },
  passed:        { Icon: CheckCircle2,   className: 'text-[#1f8a65]',                  label: 'All scenarios passed' },
  partial_failed:{ Icon: AlertTriangle,  className: 'text-[#c08532]',                  label: 'Some scenarios failed' },
  failed:        { Icon: XCircle,        className: 'text-[#cf2d56]',                  label: 'All scenarios failed' },
  execution_failed: { Icon: XCircle, className: 'text-[var(--destructive)]', label: 'Execution failed' },
  in_progress:   { Icon: ArrowRight,     className: 'text-[#9fbbe0]',                  label: 'In progress' },
  not_run:       { Icon: Circle,         className: 'text-[var(--muted-foreground)]',  label: 'Not run' },
};

/** Counts we care about, folding `error` into failed and `completed` into passed. */
function tally(summary?: TestRunExecutionSummary) {
  const by = summary?.byExecutionStatus ?? {};
  const failed = (by.failed ?? 0) + (by.error ?? 0);
  const passed = (by.passed ?? 0) + (by.completed ?? 0);
  const skipped = by.skipped ?? 0;
  const total = summary?.total ?? 0;
  const executed = summary?.executed ?? 0;
  return { failed, passed, skipped, total, executed, notExecuted: Math.max(total - executed, 0) };
}

function outcomeOf(execution: TestRunExecution): Outcome {
  if (execution.status === 'failed' && execution.ingestDiagnostics?.unattributedResults.length) return 'drift';
  const { failed, executed, total } = tally(execution.summary);
  if (execution.status === 'failed' && failed === 0) return 'execution_failed';
  if (total === 0 || executed === 0) {
    return IN_FLIGHT_STATUSES.has(execution.status) ? 'in_progress' : 'not_run';
  }
  if (failed > 0 && failed >= executed) return 'failed';
  if (failed > 0) return 'partial_failed';
  if (executed < total || IN_FLIGHT_STATUSES.has(execution.status)) return 'in_progress';
  return 'passed';
}

function formatDate(value: string | Date) {
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ExecutionHistoryPanel({
  runId,
  currentExecutionId,
  selectedExecutionId,
  refreshToken = 0,
  onSelect,
  hideSelectedSummary = false,
}: {
  runId: number;
  currentExecutionId: number | null;
  selectedExecutionId: number | null;
  /** Bump to force a refetch (e.g. after a new execution starts). */
  refreshToken?: number;
  onSelect: (execution: TestRunExecution) => void;
  /** Set when the page already shows the selected build's counts (e.g. the build card). */
  hideSelectedSummary?: boolean;
}) {
  const [executions, setExecutions] = useState<TestRunExecution[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  // Tooltip is positioned fixed — the tab strip scrolls horizontally, so an
  // absolutely-positioned popover inside it would be clipped.
  const [hovered, setHovered] = useState<{ id: number; left: number; top: number } | null>(null);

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

  const selected = executions.find((e) => e.id === selectedExecutionId);
  const selectedCounts = selected ? tally(selected.summary) : null;
  const hoveredExecution = hovered ? executions.find((e) => e.id === hovered.id) : undefined;

  return (
    <div className="flex flex-col gap-2" data-testid="execution-history-panel">
      <h2 className="text-sm font-semibold text-[var(--foreground)]">Execution Builds</h2>

      {!loaded ? (
        <p className="text-xs text-[var(--muted-foreground)]">Loading…</p>
      ) : (
        <div className="flex flex-col gap-2">
          {/* Newest build on the left; scroll/click sideways for older ones. */}
          <div
            role="tablist"
            aria-label="Execution builds"
            className="flex items-stretch gap-1 overflow-x-auto border-b border-[var(--border)]"
          >
            {executions.map((execution) => {
              const outcome = outcomeOf(execution);
              const { Icon, className: iconClass, label } = OUTCOME_CONFIG[outcome];
              const isSelected = execution.id === selectedExecutionId;
              const isCurrent = execution.id === currentExecutionId;
              return (
                <button
                  key={execution.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`Execution #${execution.executionIndex} — ${label}`}
                  onClick={() => onSelect(execution)}
                  onMouseEnter={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHovered({ id: execution.id, left: rect.left, top: rect.bottom });
                  }}
                  onMouseLeave={() => setHovered((h) => (h?.id === execution.id ? null : h))}
                  onFocus={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setHovered({ id: execution.id, left: rect.left, top: rect.bottom });
                  }}
                  onBlur={() => setHovered((h) => (h?.id === execution.id ? null : h))}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors ${
                    isSelected
                      ? 'border-[var(--accent)] font-medium text-[var(--foreground)]'
                      : 'border-transparent text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 shrink-0 ${iconClass}`} />
                  <span>#{execution.executionIndex}</span>
                  {isCurrent && (
                    <span className="text-[10px] font-medium uppercase tracking-wide rounded-full border border-[var(--border-medium)] bg-[var(--surface-400)] px-1.5 py-0.5 text-[var(--muted-foreground)]">
                      current
                    </span>
                  )}
                </button>
              );
            })}
            {page < pages && (
              <button
                type="button"
                onClick={handleShowOlder}
                disabled={loadingMore}
                className="shrink-0 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-xs font-medium text-[var(--accent)] hover:bg-[var(--surface-200)] transition-colors"
              >
                {loadingMore ? 'Loading…' : 'Show older'}
              </button>
            )}
          </div>

          {/* Details of the build the tabs point at. */}
          {selected && selectedCounts && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 text-xs text-[var(--muted-foreground)]">
              <span>{TRIGGER_LABELS[selected.trigger] ?? selected.trigger}</span>
              {selected.summary && !hideSelectedSummary && (
                <span>
                  {selectedCounts.executed}/{selectedCounts.total} executed
                  {selectedCounts.passed ? ` · ${selectedCounts.passed} passed` : ''}
                  {selectedCounts.failed ? ` · ${selectedCounts.failed} failed` : ''}
                  {selectedCounts.skipped ? ` · ${selectedCounts.skipped} skipped` : ''}
                  {selectedCounts.notExecuted ? ` · ${selectedCounts.notExecuted} not executed` : ''}
                </span>
              )}
              <span>{formatDate(selected.createdAt)}</span>
            </div>
          )}
        </div>
      )}

      {hovered && hoveredExecution && (
        <div
          role="tooltip"
          data-testid="execution-tab-tooltip"
          style={{ left: hovered.left, top: hovered.top + 6 }}
          className="fixed z-50 pointer-events-none rounded-lg border border-[var(--border)] bg-[var(--surface-100)] px-3 py-2 shadow-lg"
        >
          <p className="text-xs font-medium text-[var(--foreground)]">
            Execution #{hoveredExecution.executionIndex} — {OUTCOME_CONFIG[outcomeOf(hoveredExecution)].label}
          </p>
          <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
            {(() => {
              const c = tally(hoveredExecution.summary);
              if (c.total === 0) return 'No scenarios yet';
              const parts = [`${c.passed} passed`, `${c.failed} failed`];
              if (c.skipped) parts.push(`${c.skipped} skipped`);
              if (c.notExecuted) parts.push(`${c.notExecuted} not executed`);
              return `${parts.join(' · ')} of ${c.total}`;
            })()}
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
            {TRIGGER_LABELS[hoveredExecution.trigger] ?? hoveredExecution.trigger}
            {` · ${formatDate(hoveredExecution.createdAt)}`}
          </p>
        </div>
      )}
    </div>
  );
}
