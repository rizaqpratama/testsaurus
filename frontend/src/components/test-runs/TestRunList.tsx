'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Star } from 'lucide-react';
import { projectsApi } from '@/lib/api/projects';
import { Scope } from '@/lib/scopes';
import { useHasScope } from '@/lib/useProjectScope';
import { cn } from '@/lib/cn';
import type { TestRun, ExecutionStatus } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { summarizeItemsExpanded } from '@/lib/gherkin';

function getIntegrationProvider(run: TestRun): 'github' | null {
  if (run.executionMode !== 'automated') return null;
  if (run.testSuiteWorkflowId || run.testSuiteWorkflow) return 'github';
  const provider = (run.scopeFilter as { integrationProvider?: unknown } | null | undefined)?.integrationProvider;
  return provider === 'github' ? 'github' : null;
}

const STATUS_LABELS: Record<string, string> = {
  created: 'Created',
  pending: 'Pending',
  running: 'Running',
  ingesting: 'Ingesting',
  partial: 'Partial',
  timed_out: 'Timed Out',
  failed: 'Failed',
  stopping: 'Stopping…',
  cancelled: 'Stopped',
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const STATUS_COLORS: Record<string, string> = {
  created: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  pending: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  running: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  ingesting: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  partial: 'bg-[var(--chart-1)]/20 text-[var(--chart-1)]',
  timed_out: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
  failed: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
  stopping: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  cancelled: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  not_started: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  in_progress: 'bg-[var(--chart-4)]/20 text-[var(--chart-4)]',
  completed: 'bg-[var(--chart-2)]/20 text-[var(--success-ink)]',
};

const EXEC_COLORS: Record<ExecutionStatus, string> = {
  passed: 'bg-[var(--chart-2)]',
  failed: 'bg-[var(--destructive)]',
  error: 'bg-[var(--gold)]',
  skipped: 'bg-[var(--chart-3)]',
  other: 'bg-[var(--chart-3)]',
  not_executed: 'bg-[var(--surface-500)]',
  in_progress: 'bg-[var(--thinking)]',
  completed: 'bg-emerald-500',
};

function RunProgress({ items }: { items: TestRun['items'] }) {
  if (items.length === 0) return <span className="text-xs text-[var(--muted-foreground)]">No test cases</span>;

  // Count each Examples row of a Scenario Outline as its own scenario so a
  // run with an outline (2 sub-scenarios) + 1 plain scenario reports `total`
  // as 3, not 2. Mirrors `summarizeItemsExpanded` used by TestRunDetail.
  const { total, executed, counts } = summarizeItemsExpanded(
    items as unknown as Parameters<typeof summarizeItemsExpanded>[0],
  );

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
        <span>{executed}/{total} executed</span>
        <span className="flex gap-2">
          {counts.passed ? <span className="text-[var(--success-ink)]">{counts.passed} passed</span> : null}
          {counts.failed ? <span className="text-[var(--destructive)]">{counts.failed} failed</span> : null}
          {counts.error ? <span className="text-[var(--gold)]">{counts.error} error</span> : null}
        </span>
      </div>
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
        {(Object.entries(EXEC_COLORS) as [ExecutionStatus, string][]).map(([status, color]) =>
          counts[status] ? (
            <div
              key={status}
              className={color}
              style={{ width: `${(counts[status] / total) * 100}%` }}
            />
          ) : null,
        )}
      </div>
    </div>
  );
}

interface Props {
  runs: TestRun[];
  projectId: number;
  onDelete: (id: number) => void;
  onMeasurementSaved?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

export default function TestRunList({ runs, projectId, onDelete, onMeasurementSaved, emptyTitle = 'No test runs yet', emptyDescription = 'Create your first test run to start executing tests.' }: Props) {
  const canWriteMeasurement = useHasScope(Scope.WRITE_TEST_RUNS);
  const pendingMeasurement = useRef(false);
  const measurementGeneration = useRef(0);
  const [savingMeasurement, setSavingMeasurement] = useState<number | null>(null);
  const [measurementSaveError, setMeasurementSaveError] = useState<string | null>(null);
  const [measurementSaved, setMeasurementSaved] = useState(false);
  const [measurement, setMeasurement] = useState<{ projectId: number; ids: Set<number> } | null>(null);
  const [measurementError, setMeasurementError] = useState(false);
  const [measurementRetry, setMeasurementRetry] = useState(0);
  const [confirmRun, setConfirmRun] = useState<TestRun | null>(null);
  const hasAutomatedRuns = runs.some((run) => run.executionMode === 'automated');

  useEffect(() => {
    measurementGeneration.current++;
    pendingMeasurement.current = false;
    setSavingMeasurement(null);
    setMeasurementSaveError(null);
    setMeasurementSaved(false);
    if (!hasAutomatedRuns) return;
    let active = true;
    setMeasurement(null);
    setMeasurementError(false);
    projectsApi.getAutomationReportingRuns(projectId).then((response) => {
      if (active) setMeasurement({ projectId, ids: new Set(response.data.map((run) => run.id)) });
    }).catch(() => { if (active) setMeasurementError(true); });
    return () => { active = false; measurementGeneration.current++; };
  }, [projectId, hasAutomatedRuns, measurementRetry]);

  const measuredIds = measurement?.projectId === projectId ? measurement.ids : null;

  async function toggleMeasurement(run: TestRun) {
    if (!canWriteMeasurement || !measuredIds || pendingMeasurement.current) return;
    const generation = measurementGeneration.current;
    const wasMeasured = measuredIds.has(run.id);
    pendingMeasurement.current = true;
    setSavingMeasurement(run.id);
    setMeasurementSaveError(null);
    setMeasurementSaved(false);
    try {
      const response = await projectsApi.updateAutomationReportingRuns(projectId, wasMeasured ? [] : [run.id], wasMeasured ? [run.id] : []);
      if (generation !== measurementGeneration.current) return;
      setMeasurement({ projectId, ids: new Set(response.data.map((entry) => entry.id)) });
      setMeasurementSaved(true);
      onMeasurementSaved?.();
    } catch (cause) {
      if (generation === measurementGeneration.current) setMeasurementSaveError(`${run.name}: ${cause instanceof Error ? cause.message : 'Unable to save measurement state.'}`);
    } finally {
      if (generation === measurementGeneration.current) {
        pendingMeasurement.current = false;
        setSavingMeasurement(null);
      }
    }
  }

  if (runs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-sm font-semibold text-[var(--foreground)]">{emptyTitle}</p>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {hasAutomatedRuns && measurementError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">
          Unable to load measurement state.
          <Button variant="outline" size="sm" onClick={() => setMeasurementRetry((value) => value + 1)}>Retry</Button>
        </div>
      )}
      {measurementSaveError && <p role="alert" className="rounded-md bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{measurementSaveError}</p>}
      <p role="status" className="sr-only">{savingMeasurement !== null ? 'Saving measurement…' : measurementSaved ? 'Saved. The dashboard recalculates daily at 00:10 UTC.' : ''}</p>
      {runs.map((run) => (
        <div
          key={run.id}
          className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 hover:border-[var(--border-medium)] transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                {run.executionMode === 'automated' && (
                  <button type="button" aria-label={`Is measured: ${run.name}`}
                    aria-pressed={measuredIds?.has(run.id) ?? false}
                    aria-busy={(!measuredIds && !measurementError) || savingMeasurement === run.id}
                    disabled={!canWriteMeasurement || !measuredIds || savingMeasurement !== null}
                    onClick={() => {
                      if (!canWriteMeasurement || !measuredIds || pendingMeasurement.current || confirmRun) return;
                      setConfirmRun(run);
                    }}
                    title={measuredIds ? measuredIds.has(run.id) ? 'Included in Test Runs Measurement' : 'Not included in Test Runs Measurement' : measurementError ? 'Measurement state unavailable' : 'Loading measurement…'}
                    className={cn('inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-default disabled:opacity-50', measuredIds?.has(run.id) ? 'text-[var(--primary)]' : 'text-[var(--muted-foreground)] hover:text-[var(--primary)]')}>
                    <Star aria-hidden="true" className="size-5" fill={measuredIds?.has(run.id) ? 'currentColor' : 'none'} />
                  </button>
                )}
                <Link
                  href={`/projects/${projectId}/test-runs/${run.id}`}
                  className="font-medium text-[var(--foreground)] hover:underline truncate"
                >
                  {run.name}
                </Link>
                <span className={`inline-flex items-center rounded-full border border-[var(--border-medium)] px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[run.status] ?? STATUS_COLORS.not_started}`}>
                  {STATUS_LABELS[run.status] ?? run.status}
                </span>
                {getIntegrationProvider(run) && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium border border-[var(--border-medium)] bg-[var(--surface-400)] text-[var(--muted-foreground)]">
                    GitHub
                  </span>
                )}
              </div>
              {run.description && (
                <p className="text-sm text-[var(--muted-foreground)] mb-2 truncate">{run.description}</p>
              )}
              <RunProgress items={run.items} />
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Badge variant="outline" className="text-xs">{summarizeItemsExpanded(run.items).total} TCs</Badge>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onDelete(run.id)}
                className="text-[var(--muted-foreground)] hover:text-[var(--destructive)]"
                title="Delete run"
                data-testid={`test-run-delete-${run.id}`}
                aria-label="Delete test run"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                </svg>
              </Button>
            </div>
          </div>
          <div className="mt-2 text-xs text-[var(--muted-foreground)]">
            Created {new Date(run.createdAt).toLocaleDateString()}
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={confirmRun !== null}
        title={confirmRun && measuredIds?.has(confirmRun.id) ? 'Remove this run from measurement?' : 'Include this run in measurement?'}
        description={confirmRun && measuredIds?.has(confirmRun.id)
          ? `${confirmRun.name} will stop counting toward project measurement. The dashboard recalculates daily at 00:10 UTC.`
          : `${confirmRun?.name ?? 'This run'} will count toward project measurement. The dashboard recalculates daily at 00:10 UTC.`}
        confirmLabel={confirmRun && measuredIds?.has(confirmRun.id) ? 'Remove' : 'Include'}
        confirmVariant={confirmRun && measuredIds?.has(confirmRun.id) ? 'destructive' : 'default'}
        loading={savingMeasurement !== null}
        loadingLabel="Saving..."
        onConfirm={() => {
          const run = confirmRun;
          if (!run) return;
          setConfirmRun(null);
          void toggleMeasurement(run);
        }}
        onCancel={() => { if (savingMeasurement === null) setConfirmRun(null); }}
      />
    </div>
  );
}
