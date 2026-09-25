'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type {
  AutomationDashboard,
  AutomationDashboardExecutionRef,
  AutomationDashboardHealthRow,
  AutomationDashboardHealthState,
  Project,
} from '@/types';

const RANGE_OPTIONS = [7, 30, 90] as const;

const HEALTH_LABEL: Record<AutomationDashboardHealthState, string> = {
  healthy: 'Healthy',
  flaky: 'Flaky',
  failing: 'Failing',
  unknown: 'Unknown',
};

const HEALTH_CLASS: Record<AutomationDashboardHealthState, string> = {
  healthy: 'bg-[var(--chart-2)]/20 text-[var(--success-ink)]',
  flaky: 'bg-[var(--chart-1)]/20 text-[var(--chart-1)]',
  failing: 'bg-[var(--destructive)]/10 text-[var(--destructive)]',
  unknown: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
};

const LATEST_STATUS_CLASS: Record<string, string> = {
  passed: 'text-[var(--success-ink)]',
  failed: 'text-[var(--destructive)]',
  error: 'text-[var(--destructive)]',
};

type HealthFilter = 'all' | AutomationDashboardHealthState;

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
      <p className="text-[var(--caption)] font-semibold text-[var(--ink)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-[var(--foreground)]">{value}</p>
      {sub ? <p className="mt-0.5 text-xs text-[var(--muted-foreground)] opacity-60">{sub}</p> : null}
    </div>
  );
}

function executionHref(projectId: number, execution: Pick<AutomationDashboardExecutionRef, 'testRunId' | 'executionIndex'>) {
  return `/projects/${projectId}/test-runs/${execution.testRunId}?build=${execution.executionIndex}`;
}

function formatExecutionLabel(execution: Pick<AutomationDashboardExecutionRef, 'testRunName' | 'executionIndex' | 'finishedAt'>) {
  const date = new Date(execution.finishedAt).toLocaleDateString();
  return `${execution.testRunName} · build ${execution.executionIndex} · ${date}`;
}

function isConsecutiveUtcDay(left: string, right: string): boolean {
  const leftDate = new Date(`${left}T00:00:00.000Z`);
  const rightDate = new Date(`${right}T00:00:00.000Z`);
  return (rightDate.getTime() - leftDate.getTime()) / (24 * 60 * 60 * 1000) === 1;
}

function ErrorRateTrend({ trend }: { trend: AutomationDashboard['trend'] }) {
  const chart = useMemo(() => {
    const scored = trend.filter((point) => point.errorRate !== null);
    if (!scored.length) return null;

    const width = 640;
    const height = 180;
    const padding = { top: 16, right: 16, bottom: 28, left: 36 };
    const innerWidth = width - padding.left - padding.right;
    const innerHeight = height - padding.top - padding.bottom;

    const coords = scored.map((point, index) => {
      const x = padding.left + (scored.length === 1 ? innerWidth / 2 : (index / (scored.length - 1)) * innerWidth);
      const y = padding.top + innerHeight - ((point.errorRate ?? 0) / 100) * innerHeight;
      return { x, y, point };
    });

    const segments: typeof coords[] = [];
    let current: typeof coords = [];
    for (let index = 0; index < coords.length; index += 1) {
      current.push(coords[index]);
      if (index < coords.length - 1 && !isConsecutiveUtcDay(coords[index].point.date, coords[index + 1].point.date)) {
        segments.push(current);
        current = [];
      }
    }
    if (current.length) segments.push(current);

    const paths = segments
      .map((segment) => segment.map((entry, index) => `${index === 0 ? 'M' : 'L'} ${entry.x.toFixed(1)} ${entry.y.toFixed(1)}`).join(' '))
      .filter(Boolean);

    return { width, height, padding, innerHeight, coords, paths };
  }, [trend]);

  if (!chart) {
    return (
      <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
        <p className="text-sm font-semibold text-[var(--foreground)]">Error rate trend</p>
        <p className="mt-6 text-sm text-[var(--muted-foreground)]">No automated executions in this window.</p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-[var(--foreground)]">Error rate trend</p>
        <p className="text-xs text-[var(--muted-foreground)]">Daily pooled rate · 0–100%</p>
      </div>
      <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="h-44 w-full">
        {[0, 50, 100].map((tick) => {
          const y = chart.padding.top + chart.innerHeight - (tick / 100) * chart.innerHeight;
          return (
            <g key={tick}>
              <line
                x1={chart.padding.left}
                y1={y}
                x2={chart.width - chart.padding.right}
                y2={y}
                stroke="var(--border)"
                strokeWidth="1"
                strokeDasharray={tick === 0 ? undefined : '4 4'}
              />
              <text x={8} y={y + 4} fill="var(--muted-foreground)" fontSize="10">{tick}%</text>
            </g>
          );
        })}
        {chart.paths.map((path, index) => (
          <path key={index} d={path} fill="none" stroke="var(--destructive)" strokeWidth="2" />
        ))}
        {chart.coords.map(({ x, y, point }) => (
          <circle key={point.date} cx={x} cy={y} r="4" fill="var(--destructive)">
            <title>{`${point.date}: ${point.errorRate}% (${point.executionCount} runs)`}</title>
          </circle>
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-[11px] text-[var(--muted-foreground)]">
        <span>{trend[0]?.date}</span>
        <span>{trend[trend.length - 1]?.date}</span>
      </div>
    </div>
  );
}

function HealthRow({
  projectId,
  row,
}: {
  projectId: number;
  row: AutomationDashboardHealthRow;
}) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex rounded px-2 py-0.5 text-xs font-semibold ${HEALTH_CLASS[row.health]}`}>
              {HEALTH_LABEL[row.health]}
            </span>
            {row.tcRefId ? (
              <span className="text-xs text-[var(--muted-foreground)]">{row.tcRefId}</span>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-semibold text-[var(--foreground)]">{row.title}</p>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {row.counts.passed} passed · {row.counts.failed} failed · {row.counts.error} error · {row.counts.skipped} skipped
          </p>
          {row.latest ? (
            <div className="mt-2 space-y-1">
              <p className="text-xs text-[var(--muted-foreground)]">
                Latest:{' '}
                <span className={`font-semibold ${LATEST_STATUS_CLASS[row.latest.status] ?? ''}`}>
                  {row.latest.status}
                </span>
                {' · '}
                {new Date(row.latest.finishedAt).toLocaleString()}
              </p>
              {row.latest.errorLog ? (
                <p className="text-xs text-[var(--destructive)]">{row.latest.errorLog}</p>
              ) : null}
              <Link
                href={executionHref(projectId, row.latest)}
                className="inline-flex text-xs text-[var(--accent)] hover:underline"
              >
                {formatExecutionLabel(row.latest)}
              </Link>
            </div>
          ) : null}
        </div>
        <div className="text-right">
          <p className="text-xs text-[var(--muted-foreground)]">Failure rate</p>
          <p className="text-lg font-semibold text-[var(--foreground)]">
            {row.failureRate === null ? '—' : `${row.failureRate}%`}
          </p>
        </div>
      </div>
      {row.executions.length ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {row.executions.map((execution) => (
            <Link
              key={execution.executionId}
              href={executionHref(projectId, execution)}
              className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--accent)] hover:bg-[var(--surface-200)]"
            >
              {formatExecutionLabel(execution)}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  project: Project;
  dashboard: AutomationDashboard;
  searchInput: string;
  onSearchChange: (value: string) => void;
  onRangeChange: (range: 7 | 30 | 90) => void;
  onSuiteChange: (testSuiteId?: number) => void;
  onBranchChange: (branch?: string) => void;
  onSortChange: (sortBy: 'health' | 'failureRate') => void;
}

export default function AutomationDashboardView({
  project,
  dashboard,
  searchInput,
  onSearchChange,
  onRangeChange,
  onSuiteChange,
  onBranchChange,
  onSortChange,
}: Props) {
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all');

  const caseCounts = useMemo(() => ({
    failing: dashboard.health.filter((row) => row.health === 'failing').length,
    flaky: dashboard.health.filter((row) => row.health === 'flaky').length,
    unknown: dashboard.health.filter((row) => row.health === 'unknown').length,
    healthy: dashboard.health.filter((row) => row.health === 'healthy').length,
  }), [dashboard.health]);

  const filteredHealth = useMemo(
    () => (healthFilter === 'all'
      ? dashboard.health
      : dashboard.health.filter((row) => row.health === healthFilter)),
    [dashboard.health, healthFilter],
  );

  const lastUpdated = dashboard.lastUpdatedAt
    ? new Date(dashboard.lastUpdatedAt).toLocaleString()
    : 'No finished executions';

  const catalogDenominator = dashboard.catalogCoverage.manualCount + dashboard.catalogCoverage.modifiedCount;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-8">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--foreground)]">Automation dashboard</h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          Test health for automated runs in {project.name}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-xs text-[var(--muted-foreground)]">
          Window
          <select
            value={dashboard.rangeDays}
            onChange={(event) => onRangeChange(Number(event.target.value) as 7 | 30 | 90)}
            className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)]"
          >
            {RANGE_OPTIONS.map((days) => (
              <option key={days} value={days}>{days} days</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-[var(--muted-foreground)]">
          Suite
          <select
            value={dashboard.filters.testSuiteId ?? ''}
            onChange={(event) => onSuiteChange(event.target.value ? Number(event.target.value) : undefined)}
            className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)]"
          >
            <option value="">All suites</option>
            {dashboard.availableSuites.map((suite) => (
              <option key={suite.id} value={suite.id}>{suite.name}</option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-[var(--muted-foreground)]">
          Branch
          <select
            value={dashboard.filters.branch ?? ''}
            onChange={(event) => onBranchChange(event.target.value || undefined)}
            className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)]"
          >
            <option value="">All branches</option>
            {dashboard.availableBranches.map((branch) => (
              <option key={branch} value={branch}>{branch}</option>
            ))}
          </select>
        </label>
      </div>

      <div>
        <p className="mb-3 text-sm font-semibold text-[var(--foreground)]">Cases needing attention</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard label="Failing" value={String(caseCounts.failing)} sub="cases" />
          <StatCard label="Flaky" value={String(caseCounts.flaky)} sub="cases" />
          <StatCard label="Unknown" value={String(caseCounts.unknown)} sub="cases" />
          <StatCard label="Healthy" value={String(caseCounts.healthy)} sub="cases" />
        </div>
      </div>

      <div>
        <p className="mb-3 text-sm font-semibold text-[var(--foreground)]">Results in window</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <StatCard
            label="Error rate"
            value={dashboard.errorRate === null ? '—' : `${dashboard.errorRate}%`}
            sub={dashboard.executions.length ? `${dashboard.executions.length} executions` : 'No rate data'}
          />
          <StatCard label="Passed" value={String(dashboard.counts.passed)} sub="result rows" />
          <StatCard label="Failed" value={String(dashboard.counts.failed)} sub="result rows" />
          <StatCard label="Skipped" value={String(dashboard.counts.skipped)} sub="result rows" />
          <StatCard label="Error" value={String(dashboard.counts.error)} sub="result rows" />
        </div>
      </div>

      <p className="text-sm text-[var(--muted-foreground)]">
        Catalog coverage:{' '}
        <span className="font-semibold text-[var(--foreground)]">{dashboard.catalogCoverage.coveragePercent}%</span>
        {' · '}
        {dashboard.catalogCoverage.autoCount} auto / {catalogDenominator} manual+modified
      </p>

      <p className="text-xs text-[var(--muted-foreground)]">Last finished execution: {lastUpdated}</p>

      {dashboard.executions.length ? (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
          <p className="text-sm font-semibold text-[var(--foreground)]">Executions in window</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {dashboard.executions.map((execution) => (
              <Link
                key={execution.executionId}
                href={executionHref(project.id, execution)}
                className="rounded border border-[var(--border)] px-2 py-1 text-xs text-[var(--accent)] hover:bg-[var(--surface-200)]"
              >
                {formatExecutionLabel(execution)}
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <ErrorRateTrend trend={dashboard.trend} />

      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Test case health</h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              {filteredHealth.length} of {dashboard.health.length} case{dashboard.health.length === 1 ? '' : 's'} shown
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-xs text-[var(--muted-foreground)]">
              Search
              <input
                value={searchInput}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Title or reference"
                className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[var(--muted-foreground)]">
              Sort
              <select
                value={dashboard.filters.sortBy}
                onChange={(event) => onSortChange(event.target.value as 'health' | 'failureRate')}
                className="rounded-md border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--foreground)]"
              >
                <option value="health">Health</option>
                <option value="failureRate">Failure rate</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['all', 'failing', 'flaky', 'unknown', 'healthy'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setHealthFilter(value)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                healthFilter === value
                  ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:bg-[var(--surface-200)]'
              }`}
            >
              {value === 'all' ? 'All' : HEALTH_LABEL[value]}
            </button>
          ))}
        </div>

        {filteredHealth.length ? (
          filteredHealth.map((row) => (
            <HealthRow key={row.testCaseId} projectId={project.id} row={row} />
          ))
        ) : (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-6 text-sm text-[var(--muted-foreground)]">
            {dashboard.health.length
              ? 'No test cases match this health filter.'
              : 'No test cases produced automated results in this window.'}
          </div>
        )}
      </div>
    </div>
  );
}
