'use client';

import Link from 'next/link';
import type { Project, ProjectStats, TestRunStatus, TestCaseStatus, TestCasePriority } from '@/types';
import { Badge } from '@/components/ui/Badge';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const RUN_STATUS_LABEL: Record<TestRunStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
};

const RUN_STATUS_CLASS: Record<TestRunStatus, string> = {
  not_started: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  in_progress: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  completed: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
};

const TC_STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
  active: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  deprecated: 'bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400',
};

const TC_PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4">
      <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{value}</p>
      {sub && <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function StackedBar({ segments }: { segments: { label: string; count: number; total: number; color: string }[] }) {
  const nonZero = segments.filter((s) => s.count > 0);
  if (nonZero.length === 0) return <div className="h-2 w-full rounded-full bg-gray-200 dark:bg-gray-700" />;
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
      {nonZero.map((s) => (
        <div
          key={s.label}
          className={`${s.color} transition-all`}
          style={{ width: `${(s.count / s.total) * 100}%` }}
          title={`${s.label}: ${s.count}`}
        />
      ))}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">{children}</h2>;
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 ${className}`}>
      {children}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface Props {
  project: Project;
  stats: ProjectStats;
}

export default function ProjectDashboard({ project, stats }: Props) {
  const { testCases: tc, testRuns: tr, coverage, tags, folderBreakdown, teamWorkload } = stats;

  // Pass rate from latest completed run
  const latestCompleted = tr.passRateTrend[0];
  const passRateDisplay = latestCompleted ? `${latestCompleted.passRate}%` : '—';
  const passRateSub = latestCompleted ? `from "${latestCompleted.name}"` : 'no completed runs';

  const activePct = tc.total > 0 ? Math.round((tc.byStatus.active / tc.total) * 100) : 0;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">{project.name}</h1>
        {project.description && (
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{project.description}</p>
        )}
      </div>

      {/* Row 1 — Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Test Cases" value={tc.total} />
        <StatCard label="Active Test Cases" value={tc.byStatus.active} sub={`${activePct}% of total`} />
        <StatCard label="Total Test Runs" value={tr.total} />
        <StatCard label="Pass Rate" value={passRateDisplay} sub={passRateSub} />
      </div>

      {/* Row 2 — Status/Priority/Coverage */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* TC by Status */}
        <Card>
          <SectionTitle>Test Cases by Status</SectionTitle>
          <StackedBar
            segments={[
              { label: 'Active', count: tc.byStatus.active, total: tc.total, color: 'bg-green-500' },
              { label: 'Draft', count: tc.byStatus.draft, total: tc.total, color: 'bg-gray-400' },
              { label: 'Deprecated', count: tc.byStatus.deprecated, total: tc.total, color: 'bg-red-400' },
            ]}
          />
          <div className="mt-3 space-y-1">
            {([['Active', tc.byStatus.active, 'bg-green-500'], ['Draft', tc.byStatus.draft, 'bg-gray-400'], ['Deprecated', tc.byStatus.deprecated, 'bg-red-400']] as [string, number, string][]).map(([label, count, color]) => (
              <div key={label} className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                <span className="flex items-center gap-1.5">
                  <span className={`inline-block w-2 h-2 rounded-full ${color}`} />
                  {label}
                </span>
                <span className="font-medium">{count}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* TC by Priority */}
        <Card>
          <SectionTitle>Test Cases by Priority</SectionTitle>
          <StackedBar
            segments={[
              { label: 'Critical', count: tc.byPriority.critical, total: tc.total, color: 'bg-red-500' },
              { label: 'High', count: tc.byPriority.high, total: tc.total, color: 'bg-orange-500' },
              { label: 'Medium', count: tc.byPriority.medium, total: tc.total, color: 'bg-yellow-500' },
              { label: 'Low', count: tc.byPriority.low, total: tc.total, color: 'bg-sky-400' },
            ]}
          />
          <div className="mt-3 space-y-1">
            {([['Critical', tc.byPriority.critical, 'bg-red-500'], ['High', tc.byPriority.high, 'bg-orange-500'], ['Medium', tc.byPriority.medium, 'bg-yellow-500'], ['Low', tc.byPriority.low, 'bg-sky-400']] as [string, number, string][]).map(([label, count, color]) => (
              <div key={label} className="flex items-center justify-between text-xs text-gray-600 dark:text-gray-400">
                <span className="flex items-center gap-1.5">
                  <span className={`inline-block w-2 h-2 rounded-full ${color}`} />
                  {label}
                </span>
                <span className="font-medium">{count}</span>
              </div>
            ))}
          </div>
        </Card>

        {/* Test Coverage */}
        <Card>
          <SectionTitle>Test Coverage</SectionTitle>
          {coverage.activeTcCount === 0 ? (
            <p className="text-xs text-gray-400">No active test cases.</p>
          ) : (
            <>
              <div className="flex items-end justify-between mb-2">
                <span className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                  {Math.round((coverage.coveredTcCount / coverage.activeTcCount) * 100)}%
                </span>
                <span className="text-xs text-gray-400">
                  {coverage.coveredTcCount}/{coverage.activeTcCount} active TCs
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                <div
                  className="h-full bg-indigo-500 transition-all"
                  style={{ width: `${(coverage.coveredTcCount / coverage.activeTcCount) * 100}%` }}
                />
              </div>
              <p className="text-xs text-gray-400 mt-2">Active TCs included in at least one run</p>
            </>
          )}
        </Card>
      </div>

      {/* Row 3 — Tags */}
      {tags.length > 0 && (
        <div>
          <SectionTitle>Top Tags</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium"
                style={{ backgroundColor: tag.color + '22', color: tag.color }}
              >
                {tag.name}
                <span className="opacity-60">{tag.count}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Row 4 — Recent Runs + Recent TCs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Recent Test Runs */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <SectionTitle>Recent Test Runs</SectionTitle>
            <Link href={`/projects/${project.id}/test-runs`} className="text-xs text-blue-600 hover:underline">
              View all →
            </Link>
          </div>
          {tr.recent.length === 0 ? (
            <p className="text-xs text-gray-400">No test runs yet.</p>
          ) : (
            <div className="space-y-2">
              {tr.recent.map((run) => {
                const total = run.itemCount;
                const passW = total > 0 ? (run.passCount / total) * 100 : 0;
                const failW = total > 0 ? (run.failCount / total) * 100 : 0;
                const skipW = total > 0 ? (run.skipCount / total) * 100 : 0;
                const errW = total > 0 ? (run.errorCount / total) * 100 : 0;
                return (
                  <Link
                    key={run.id}
                    href={`/projects/${project.id}/test-runs/${run.id}`}
                    className="block rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{run.name}</span>
                      <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${RUN_STATUS_CLASS[run.status as TestRunStatus]}`}>
                        {RUN_STATUS_LABEL[run.status as TestRunStatus]}
                      </span>
                    </div>
                    {total > 0 && (
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                        <div className="bg-green-500" style={{ width: `${passW}%` }} />
                        <div className="bg-red-500" style={{ width: `${failW}%` }} />
                        <div className="bg-yellow-500" style={{ width: `${skipW}%` }} />
                        <div className="bg-orange-500" style={{ width: `${errW}%` }} />
                      </div>
                    )}
                    <p className="text-xs text-gray-400 mt-1">{total} TCs · {new Date(run.createdAt).toLocaleDateString()}</p>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Test Cases */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <SectionTitle>Recent Test Cases</SectionTitle>
            <Link href={`/projects/${project.id}/test-cases`} className="text-xs text-blue-600 hover:underline">
              View all →
            </Link>
          </div>
          {tc.recentlyAdded.length === 0 ? (
            <p className="text-xs text-gray-400">No test cases yet.</p>
          ) : (
            <div className="space-y-2">
              {tc.recentlyAdded.map((t) => (
                <Link
                  key={t.id}
                  href={`/projects/${project.id}/test-cases/${t.id}`}
                  className="block rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {t.refId && <span className="text-xs text-gray-400 font-mono">{t.refId} </span>}
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">{t.title}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium ${TC_STATUS_CLASS[t.status]}`}>
                        {t.status}
                      </span>
                      <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-xs font-medium ${TC_PRIORITY_CLASS[t.priority]}`}>
                        {t.priority}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">{new Date(t.createdAt).toLocaleDateString()}</p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 5 — Pass Rate Trend */}
      {tr.passRateTrend.length > 0 && (
        <div>
          <SectionTitle>Pass Rate Trend (Last {tr.passRateTrend.length} Completed Runs)</SectionTitle>
          <Card>
            <div className="flex items-end gap-3 h-20">
              {tr.passRateTrend.slice().reverse().map((run) => (
                <div key={run.id} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{run.passRate}%</span>
                  <div className="w-full flex items-end" style={{ height: '48px' }}>
                    <div
                      className="w-full rounded-t bg-green-500"
                      style={{ height: `${run.passRate}%` }}
                      title={`${run.name}: ${run.passRate}%`}
                    />
                  </div>
                  <span className="text-xs text-gray-400 text-center truncate w-full" title={run.name}>
                    {run.name.length > 10 ? run.name.slice(0, 10) + '…' : run.name}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Row 6 — Folder Breakdown + Team Workload */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Folder Breakdown */}
        {folderBreakdown.length > 0 && (
          <div>
            <SectionTitle>Folder Breakdown</SectionTitle>
            <Card>
              <div className="space-y-2">
                {folderBreakdown.map((f) => {
                  const pct = tc.total > 0 ? (f.testCaseCount / tc.total) * 100 : 0;
                  return (
                    <div key={f.id}>
                      <div className="flex items-center justify-between text-xs mb-0.5">
                        <span className="text-gray-700 dark:text-gray-300 truncate">{f.name}</span>
                        <span className="text-gray-400 shrink-0 ml-2">{f.testCaseCount}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                        <div className="h-full bg-indigo-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        )}

        {/* Team Workload */}
        {teamWorkload.length > 0 && (
          <div>
            <SectionTitle>Team Workload (In-Progress Runs)</SectionTitle>
            <Card>
              <div className="space-y-3">
                {teamWorkload.map((w) => {
                  const pct = w.total > 0 ? (w.done / w.total) * 100 : 0;
                  return (
                    <div key={w.assignedTo}>
                      <div className="flex items-center justify-between text-xs mb-0.5">
                        <span className="text-gray-700 dark:text-gray-300">{w.assignedTo}</span>
                        <span className="text-gray-400">{w.done}/{w.total}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                        <div className="h-full bg-blue-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>
        )}
      </div>

    </div>
  );
}
