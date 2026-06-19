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

const getStatusStyles = (status: string) => {
  const normalized = status.toLowerCase();
  if (normalized === 'passed' || normalized === 'success') {
    return 'bg-[var(--semantic-success)]/15 text-[var(--semantic-success)] border border-[var(--semantic-success)]/30';
  }
  if (normalized === 'failed' || normalized === 'error') {
    return 'bg-[var(--semantic-error)]/15 text-[var(--semantic-error)] border border-[var(--semantic-error)]/30';
  }
  if (normalized === 'skipped' || normalized === 'not_executed') {
    return 'bg-[var(--surface-strong)] text-[var(--muted)] border border-[var(--hairline-strong)]';
  }
  return 'bg-[var(--surface-strong)] text-[var(--ink)] border border-[var(--hairline)]';
};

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
          <span className="ml-2 font-body text-[var(--body-sm)] text-[var(--body)]">Connecting to test cases stream</span>
        </div>
      </div>
    );
  }

  if (!isTestCasesConnected && testCases.length === 0) {
    return (
      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
        <span className="font-body text-[var(--body-sm)] text-[var(--muted)]">Not connected to test cases stream</span>
      </div>
    );
  }

  if (isTestCasesConnected && testCases.length === 0) {
    return (
      <div className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4">
        <span className="font-body text-[var(--body-sm)] text-[var(--muted)]">No test case executed</span>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-0">
      {error && (
        <div className="border-b border-[var(--hairline)] px-4 py-3">
          <span className="font-body text-[var(--body-sm)] text-[var(--semantic-error)]">{error}</span>
        </div>
      )}
      <table className="w-full table-auto">
        <thead>
          <tr className="border-b border-[var(--hairline)] bg-[var(--canvas)]">
            <th colSpan={6} className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="font-body text-[11px] text-[var(--muted)]">
                  Showing {filteredTestCases.length} of {testCases.length} entries
                </span>
                <label className="flex items-center gap-2 font-body text-[11px] text-[var(--muted)]">
                  <span>Search:</span>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="scenario, status, error"
                    className="h-8 w-56 rounded-[var(--rounded-sm)] border border-[var(--hairline-strong)] bg-[var(--surface-card)] px-3 py-1.5 font-body text-[var(--body-sm)] text-[var(--ink)] placeholder:text-[var(--muted-soft)] focus:border-[var(--ink)] focus:outline-none focus:ring-1 focus:ring-[var(--ink)]"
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
                className="cursor-pointer px-4 py-3 text-left font-body text-[var(--caption)] font-medium text-[var(--muted)]"
                onClick={() => handleSort(field)}
              >
                {label} {sortConfig?.field === field ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
              </th>
            ))}
            <th className="px-4 py-3 text-left font-body text-[var(--caption)] font-medium text-[var(--muted)]">
              Error Message
            </th>
          </tr>
        </thead>
        <tbody>
          {filteredTestCases.map((testCase, index) => {
            return (
              <tr key={index} className="border-b border-[var(--hairline-soft)] hover:bg-[var(--canvas-soft)]">
                <td className="px-4 py-3 font-body text-[var(--body-sm)] text-[var(--ink)]">{testCase.scenario_name}</td>
                <td className="px-4 py-3">
                  <span className={`inline-block rounded-[var(--rounded-pill)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.5px] ${getStatusStyles(testCase.status)}`}>
                    {testCase.status.replace(/[^a-zA-Z0-9]+/g, ' ').trim()}
                  </span>
                </td>
                <td className="px-4 py-3 font-body text-[var(--body-sm)] text-[var(--body)]">{formatTime(testCase.start_time)}</td>
                <td className="px-4 py-3 font-body text-[var(--body-sm)] text-[var(--body)]">{formatTime(testCase.end_time)}</td>
                <td className="px-4 py-3 font-body text-[var(--body-sm)] text-[var(--body)]">{formatDuration(testCase.start_time, testCase.end_time)}</td>
                <td className="px-4 py-3 font-body text-[var(--body-sm)]">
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
        <div className="border-t border-[var(--hairline)] px-4 py-6 text-center">
          <span className="font-body text-[var(--body-sm)] text-[var(--muted)]">No test cases match your search</span>
        </div>
      )}
    </div>
  );
}
