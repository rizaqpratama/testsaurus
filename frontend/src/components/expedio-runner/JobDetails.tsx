'use client';

import { useState, useEffect } from 'react';
import { cn } from '@/lib/cn';
import { fetchJobTestCases } from '@/lib/api/expedio-runner';

interface TestCase {
  scenario_name: string;
  status: string;
  start_time: string;
  end_time: string;
  duration: number;
  error_message: string | null;
}

interface JobDetailsProps {
  buildKey: string;
  phase: string;
  queue: string;
  jobKey: string;
}

type SortField = 'scenario_name' | 'status' | 'start_time' | 'end_time' | 'duration';
type SortConfig = { field: SortField; direction: 'asc' | 'desc' } | null;

function formatDuration(start: string, end: string): string {
  if (!start || !end) return '-';
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  const diff = Math.max(0, e - s);
  const mins = Math.floor(diff / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatTime(ts: string): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const STATUS_STYLES: Record<string, { bg: string; text: string }> = {
  passed: { bg: 'bg-[var(--semantic-success)]/10', text: 'text-[var(--semantic-success)]' },
  failed: { bg: 'bg-[var(--semantic-error)]/10', text: 'text-[var(--semantic-error)]' },
  skipped: { bg: 'bg-[var(--timeline-grep)]/10', text: 'text-[var(--semantic-success)]' },
  not_executed: { bg: 'bg-[var(--muted)]/10', text: 'text-[var(--muted)]' },
  error: { bg: 'bg-[var(--semantic-error)]/10', text: 'text-[var(--semantic-error)]' },
};

export default function JobDetails({ buildKey, phase, queue, jobKey }: JobDetailsProps) {
  const [testCases, setTestCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortConfig, setSortConfig] = useState<SortConfig>({
    field: 'scenario_name',
    direction: 'asc',
  });

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await fetchJobTestCases(buildKey, phase, queue, jobKey);
        setTestCases(data as TestCase[]);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to load test cases');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [buildKey, phase, queue, jobKey]);

  function handleSort(field: SortField) {
    setSortConfig((current) => {
      if (!current || current.field !== field) return { field, direction: 'asc' as const };
      return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
    });
  }

  const sorted = [...testCases].sort((a, b) => {
    if (!sortConfig) return 0;
    const { field, direction } = sortConfig;
    const aVal = a[field];
    const bVal = b[field];
    if (aVal === bVal) return 0;
    if (aVal === null || aVal === undefined) return 1;
    if (bVal === null || bVal === undefined) return -1;
    let cmp = 0;
    if (typeof aVal === 'string' && typeof bVal === 'string') {
      cmp = aVal.localeCompare(bVal);
    } else if (typeof aVal === 'number' && typeof bVal === 'number') {
      cmp = aVal - bVal;
    }
    return direction === 'asc' ? cmp : -cmp;
  });

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        <div className="border-b border-[var(--hairline)] px-4 py-3">
          <h3 className="text-[var(--title-md)] font-semibold text-[var(--ink)]">
            Test Cases — {jobKey}
          </h3>
          <p className="mt-0.5 text-[var(--body-sm)] text-[var(--muted)]">
            Phase: {phase} · Queue: {queue}
          </p>
        </div>

        {loading && testCases.length === 0 ? (
          <div className="flex items-center justify-center px-4 py-12">
            <div className="size-6 rounded-full border-2 border-[var(--primary)] border-t-transparent animate-spin" />
            <span className="ml-3 text-[var(--body-sm)] text-[var(--muted)]">
              Loading test cases...
            </span>
          </div>
        ) : error ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[var(--body-sm)] text-[var(--semantic-error)]">{error}</p>
          </div>
        ) : testCases.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[var(--body-sm)] text-[var(--muted)]">No test cases found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-[var(--hairline)]">
                  {(
                    [
                      ['scenario_name', 'Test Case'],
                      ['status', 'Status'],
                      ['start_time', 'Start'],
                      ['end_time', 'End'],
                      ['duration', 'Duration'],
                    ] as [SortField, string][]
                  ).map(([field, label]) => (
                    <th
                      key={field}
                      onClick={() => handleSort(field)}
                      className="cursor-pointer px-4 py-3 text-left text-[var(--caption)] font-medium text-[var(--muted)] hover:text-[var(--ink)] select-none"
                    >
                      <span className="inline-flex items-center gap-1">
                        {label}
                        {sortConfig?.field === field && (
                          <span className="text-[var(--primary)]">
                            {sortConfig.direction === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </span>
                    </th>
                  ))}
                  <th className="px-4 py-3 text-left text-[var(--caption)] font-medium text-[var(--muted)]">
                    Error
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((tc, i) => {
                  const statusKey = tc.status?.toLowerCase() ?? '';
                  const style = STATUS_STYLES[statusKey] ?? { bg: 'bg-[var(--surface-strong)]', text: 'text-[var(--body)]' };
                  return (
                    <tr
                      key={i}
                      className="border-b border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)]"
                    >
                      <td className="px-4 py-3 text-[var(--body-sm)] text-[var(--ink)]">
                        {tc.scenario_name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-flex rounded-[var(--rounded-pill)] px-2 py-0.5 text-[var(--caption)] font-medium uppercase',
                            style.bg,
                            style.text
                          )}
                        >
                          {statusKey.replace(/[^a-zA-Z0-9]+/g, ' ').trim()}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--body-sm)] text-[var(--muted)]">
                        {formatTime(tc.start_time)}
                      </td>
                      <td className="px-4 py-3 text-[var(--body-sm)] text-[var(--muted)]">
                        {formatTime(tc.end_time)}
                      </td>
                      <td className="px-4 py-3 text-[var(--body-sm)] text-[var(--muted)]">
                        {tc.duration ? `${(tc.duration / 1000).toFixed(1)}s` : '-'}
                      </td>
                      <td className="px-4 py-3 text-[var(--body-sm)] text-[var(--semantic-error)]">
                        {tc.error_message ? (
                          <span title={tc.error_message} className="line-clamp-1 max-w-xs">
                            {tc.error_message}
                          </span>
                        ) : (
                          <span className="text-[var(--muted-soft)]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}