'use client';

import Link from 'next/link';
import type { TestRun, ExecutionStatus } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const STATUS_COLORS: Record<string, string> = {
  not_started: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  in_progress: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  completed: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
};

const EXEC_COLORS: Record<ExecutionStatus, string> = {
  passed: 'bg-green-500',
  failed: 'bg-red-500',
  error: 'bg-orange-500',
  skipped: 'bg-yellow-500',
  other: 'bg-purple-500',
  not_executed: 'bg-gray-300 dark:bg-gray-600',
};

function RunProgress({ items }: { items: TestRun['items'] }) {
  const total = items.length;
  if (total === 0) return <span className="text-xs text-gray-400">No test cases</span>;

  const counts = items.reduce(
    (acc, item) => {
      acc[item.executionStatus] = (acc[item.executionStatus] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  const executed = total - (counts.not_executed || 0);

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
        <span>{executed}/{total} executed</span>
        <span className="flex gap-2">
          {counts.passed ? <span className="text-green-600">{counts.passed} passed</span> : null}
          {counts.failed ? <span className="text-red-600">{counts.failed} failed</span> : null}
          {counts.error ? <span className="text-orange-600">{counts.error} error</span> : null}
        </span>
      </div>
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
        {(Object.entries(EXEC_COLORS) as [ExecutionStatus, string][]).map(([status, color]) =>
          counts[status] ? (
            <div
              key={status}
              className={`${color} transition-all`}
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
        <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">No test runs yet</p>
        <p className="text-sm text-gray-500 mt-1">Create your first test run to start executing tests.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {runs.map((run) => (
        <div
          key={run.id}
          className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Link
                  href={`/projects/${projectId}/test-runs/${run.id}`}
                  className="font-medium text-gray-900 dark:text-gray-100 hover:underline truncate"
                >
                  {run.name}
                </Link>
                <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_COLORS[run.status]}`}>
                  {STATUS_LABELS[run.status]}
                </span>
              </div>
              {run.description && (
                <p className="text-sm text-gray-500 dark:text-gray-400 mb-2 truncate">{run.description}</p>
              )}
              <RunProgress items={run.items} />
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Badge variant="outline" className="text-xs">{run.items.length} TCs</Badge>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onDelete(run.id)}
                className="text-gray-400 hover:text-red-500"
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
          <div className="mt-2 text-xs text-gray-400 dark:text-gray-500">
            Created {new Date(run.createdAt).toLocaleDateString()}
          </div>
        </div>
      ))}
    </div>
  );
}
