'use client';

import Link from 'next/link';
import type { TestRun, ExecutionStatus } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { summarizeItemsExpanded } from '@/lib/gherkin';

function getIntegrationProvider(run: TestRun): 'github' | 'bamboo' | null {
  if (run.executionMode !== 'automated') return null;
  if (run.testSuiteBambooPlanId || run.testSuiteBambooPlan) return 'bamboo';
  if (run.testSuiteWorkflowId || run.testSuiteWorkflow) return 'github';
  const provider = (run.scopeFilter as { integrationProvider?: unknown } | null | undefined)?.integrationProvider;
  if (provider === 'bamboo' || provider === 'github') return provider;
  return 'github';
}

const STATUS_LABELS: Record<string, string> = {
  created: 'Created',
  pending: 'Pending',
  running: 'Running',
  ingesting: 'Ingesting',
  partial: 'Partial',
  timed_out: 'Timed Out',
  failed: 'Failed',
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
}

export default function TestRunList({ runs, projectId, onDelete }: Props) {
  if (runs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <p className="text-sm font-semibold text-[var(--foreground)]">No test runs yet</p>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">Create your first test run to start executing tests.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {runs.map((run) => (
        <div
          key={run.id}
          className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 hover:border-[var(--border-medium)] transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Link
                  href={`/projects/${projectId}/test-runs/${run.id}`}
                  className="font-medium text-[var(--foreground)] hover:underline truncate"
                >
                  {run.name}
                </Link>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[run.status] ?? STATUS_COLORS.not_started}`}>
                  {STATUS_LABELS[run.status] ?? run.status}
                </span>
                {getIntegrationProvider(run) && (
                  <span className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium bg-[var(--surface-400)] text-[var(--muted-foreground)]">
                    {getIntegrationProvider(run) === 'bamboo' ? 'Bamboo' : 'GitHub'}
                  </span>
                )}
              </div>
              {run.description && (
                <p className="text-sm text-[var(--muted-foreground)] mb-2 truncate">{run.description}</p>
              )}
              <RunProgress items={run.items} />
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Badge variant="outline" className="text-xs">{run.items.length} TCs</Badge>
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
    </div>
  );
}
