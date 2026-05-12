'use client';

import { useMemo, useState } from 'react';
import type { StreamTestCase } from '@/hooks/useFetchTestCases';

interface TestCaseDetailsProps {
  testCases: StreamTestCase[];
  isLoading: boolean;
  isTestCasesConnected: boolean;
  error: string | null;
}

type SortConfig = {
  field: keyof StreamTestCase;
  direction: 'asc' | 'desc';
} | null;

function formatTime(ts: string): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleString();
}

function formatDuration(startTime: string, endTime: string): string {
  if (!startTime || !endTime) return '-';
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();
  const diff = end - start;
  const seconds = Math.floor(diff / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

export default function TestCaseDetails({
  testCases,
  isLoading,
  isTestCasesConnected,
  error,
}: TestCaseDetailsProps) {
  const [sortConfig, setSortConfig] = useState<SortConfig>({ field: 'scenario_name', direction: 'asc' });
  const [search, setSearch] = useState('');

  const handleSort = (field: keyof StreamTestCase) => {
    setSortConfig((current) => {
      if (!current || current.field !== field) return { field, direction: 'asc' };
      return { field, direction: current.direction === 'asc' ? 'desc' : 'asc' };
    });
  };

  const sortedTestCases = useMemo(() => {
    if (!sortConfig) return testCases;
    return [...testCases].sort((a, b) => {
      const aValue = a[sortConfig.field];
      const bValue = b[sortConfig.field];
      if (aValue === bValue) return 0;
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;
      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortConfig.direction === 'asc' ? aValue.localeCompare(bValue) : bValue.localeCompare(aValue);
      }
      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortConfig.direction === 'asc' ? aValue - bValue : bValue - aValue;
      }
      return 0;
    });
  }, [sortConfig, testCases]);

  const filteredTestCases = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return sortedTestCases;
    return sortedTestCases.filter((tc) => {
      const scenario = (tc.scenario_name ?? '').toLowerCase();
      const status = (tc.status ?? '').toLowerCase();
      const err = (tc.error_message ?? '').toLowerCase();
      return scenario.includes(query) || status.includes(query) || err.includes(query);
    });
  }, [sortedTestCases, search]);

  if (isLoading && testCases.length === 0) {
    return (
      <div className="p-4">
        <div className="flex items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[var(--primary)]" />
          <span className="ml-2 text-[var(--body-sm)] text-[var(--body)]">Connecting to test cases stream</span>
        </div>
      </div>
    );
  }

  if (!isTestCasesConnected && testCases.length === 0) {
    return <div className="rounded-[var(--rounded-md)] bg-[var(--timeline-grep)]/20 p-4 text-[var(--timeline-grep)]">Not connected to test cases stream</div>;
  }

  if (isTestCasesConnected && testCases.length === 0) {
    return <div className="rounded-[var(--rounded-md)] bg-[var(--timeline-grep)]/20 p-4 text-[var(--timeline-grep)]">No test case executed</div>;
  }

  return (
    <div className="overflow-x-auto p-4">
      {error && <p className="mb-3 text-[var(--body-sm)] text-[var(--semantic-error)]">{error}</p>}
      <table className="w-full table-auto">
        <thead>
          <tr className="border-b border-[var(--hairline-soft)] bg-[var(--canvas)]">
            <th colSpan={6} className="px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-[var(--muted-foreground)]">
                  Showing {filteredTestCases.length} of {testCases.length} entries
                </span>
                <label className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
                  <span>Search:</span>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="scenario, status, error"
                    className="h-7 w-56 rounded-[var(--rounded-sm)] border border-[var(--border)] bg-[var(--surface-100)] px-2 text-[var(--body-sm)] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </label>
              </div>
            </th>
          </tr>
          <tr className="border-b border-[var(--hairline)] bg-[var(--canvas-soft)]">
            {([
              ['scenario_name', 'Test Case Name'],
              ['status', 'Status'],
              ['start_time', 'Start Time'],
              ['end_time', 'End Time'],
              ['duration', 'Duration'],
            ] as [keyof StreamTestCase, string][]).map(([field, label]) => (
              <th
                key={field}
                className="cursor-pointer px-4 py-2 text-left text-[var(--caption)] font-medium text-[var(--muted)]"
                onClick={() => handleSort(field)}
              >
                {label} {sortConfig?.field === field ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
              </th>
            ))}
            <th className="px-4 py-2 text-left text-[var(--caption)] font-medium text-[var(--muted)]">Error Message</th>
          </tr>
        </thead>
        <tbody>
          {filteredTestCases.map((testCase, index) => {
            const status = testCase.status.toLowerCase();
            const statusClass =
              status === 'passed'
                ? 'bg-[var(--semantic-success)]/20 text-[var(--semantic-success)]'
                : status === 'failed'
                ? 'bg-[var(--semantic-error)]/80 text-[var(--on-primary)]'
                : status === 'skipped'
                ? 'bg-[var(--timeline-grep)]/20 text-[var(--timeline-grep)]'
                : status === 'not_executed'
                ? 'bg-[var(--surface-strong)] text-[var(--ink)]'
                : status === 'error'
                ? 'bg-[var(--semantic-error)]/20 text-[var(--semantic-error)]'
                : 'bg-[var(--surface-strong)] text-[var(--body)]';

            return (
              <tr key={index} className="border-b border-[var(--hairline-soft)]">
                <td className="px-4 py-2 text-[var(--body-sm)] text-[var(--ink)]">{testCase.scenario_name}</td>
                <td className="px-4 py-2">
                  <span className={`rounded-[var(--rounded-pill)] px-2 py-1 text-xs ${statusClass}`}>
                    {testCase.status.replace(/[^a-zA-Z0-9]+/g, ' ').trim().toUpperCase()}
                  </span>
                </td>
                <td className="px-4 py-2 text-[var(--body-sm)] text-[var(--body)]">{formatTime(testCase.start_time)}</td>
                <td className="px-4 py-2 text-[var(--body-sm)] text-[var(--body)]">{formatTime(testCase.end_time)}</td>
                <td className="px-4 py-2 text-[var(--body-sm)] text-[var(--body)]">{formatDuration(testCase.start_time, testCase.end_time)}</td>
                <td className="px-4 py-2 text-[var(--body-sm)]">
                  {testCase.error_message ? (
                    <span className="text-[var(--semantic-error)]">{testCase.error_message}</span>
                  ) : (
                    <span className="text-[var(--muted)]">-</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {filteredTestCases.length === 0 && (
        <p className="mt-3 text-center text-xs text-[var(--muted-foreground)]">No test cases match your search</p>
      )}
    </div>
  );
}
