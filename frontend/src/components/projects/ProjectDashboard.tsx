'use client';

import Link from 'next/link';
import type { AutomationFailureRate, Project, ProjectStats, TestRunStatus, TestCaseStatus, TestCasePriority } from '@/types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

const RUN_STATUS_LABEL: Partial<Record<TestRunStatus, string>> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  created: 'Created',
  pending: 'Pending',
  running: 'Running',
  ingesting: 'Ingesting',
  partial: 'Partial',
  timed_out: 'Timed Out',
  failed: 'Failed',
};

const RUN_STATUS_CLASS: Partial<Record<TestRunStatus, string>> = {
  not_started: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  in_progress: 'bg-[var(--chart-4)] text-[var(--foreground)]',
  completed: 'bg-[var(--chart-2)] text-[var(--foreground)]',
  created: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  pending: 'bg-[var(--chart-4)] text-[var(--foreground)]',
  running: 'bg-[var(--chart-4)] text-[var(--foreground)]',
  ingesting: 'bg-[var(--chart-4)] text-[var(--foreground)]',
  partial: 'bg-[var(--chart-1)] text-[var(--foreground)]',
  timed_out: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
  failed: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const TC_STATUS_CLASS: Record<TestCaseStatus, string> = {
  draft: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  active: 'bg-[var(--chart-2)] text-[var(--foreground)]',
  deprecated: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const TC_PRIORITY_CLASS: Record<TestCasePriority, string> = {
  low: 'bg-[var(--surface-400)] text-[var(--muted-foreground)]',
  medium: 'bg-[var(--chart-4)] text-[var(--foreground)]',
  high: 'bg-[var(--chart-1)] text-[var(--foreground)]',
  critical: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--card)] p-4">
      <p className="text-[var(--caption)] font-semibold text-[var(--ink)]">{label}</p>
      <p className="mt-1 text-2xl font-bold text-[var(--foreground)]">{value}</p>
      {sub && <p className="text-xs text-[var(--muted-foreground)] mt-0.5 opacity-60">{sub}</p>}
    </div>
  );
}

function StackedBar({ segments }: { segments: { label: string; count: number; total: number; color: string }[] }) {
  const nonZero = segments.filter((s) => s.count > 0);
  if (nonZero.length === 0) return <div className="h-2 w-full rounded-full bg-[var(--surface-400)]" />;
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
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
  return <h2 className="text-sm font-semibold text-[var(--foreground)] mb-3">{children}</h2>;
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-[var(--border)] bg-[var(--card)] p-4 ${className}`}>
      {children}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface Props {
  project: Project;
  stats: ProjectStats;
  failureRate?: AutomationFailureRate | null;
}

export default function ProjectDashboard({ project, stats, failureRate }: Props) {
  const { testCases: tc, testRuns: tr, coverage, tags, folderBreakdown, teamWorkload } = stats;

  // Pass rate from latest completed run
  const latestCompleted = tr.passRateTrend[0];
  const passRateDisplay = latestCompleted ? `${latestCompleted.passRate}%` : '—';
  const passRateSub = latestCompleted ? `from "${latestCompleted.name}"` : 'no completed runs';

  const activePct = tc.total > 0 ? Math.round((tc.byStatus.active / tc.total) * 100) : 0;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[var(--foreground)]">{project.name}</h1>
        {project.description && (
          <p className="text-sm text-[var(--muted-foreground)] mt-1">{project.description}</p>
        )}
      </div>

      {/* Row 1 — Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatCard label="Total Test Cases" value={tc.total} />
        <StatCard label="Active Test Cases" value={tc.byStatus.active} sub={`${activePct}% of total`} />
        <StatCard label="Total Test Runs" value={tr.total} />
        <StatCard label="Pass Rate" value={passRateDisplay} sub={passRateSub} />
      </div>

      {failureRate && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <SectionTitle>Automation Failure Rate</SectionTitle>
              {failureRate.failureRate === null ? (
                <p className="text-sm text-[var(--muted-foreground)]">{failureRate.message ?? 'No eligible automated execution results yet.'}</p>
              ) : (
                <>
                  <p className="text-2xl font-semibold text-[var(--foreground)]">{failureRate.failureRate.toFixed(1)}%</p>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">{failureRate.failedCount + failureRate.errorCount} failed or errored out of {failureRate.executedCount} tests that ran.</p>
                </>
              )}
              {failureRate.calculatedAt && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Calculated {new Date(failureRate.calculatedAt).toLocaleString()}.</p>}
            </div>
            <Link href={`/projects/${project.id}/settings/automation-reporting`} className="text-xs text-[var(--accent)] hover:underline">
              Configure reporting →
            </Link>
          </div>
          {failureRate.availability === 'stale' && <p className="mt-3 rounded-md bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">{failureRate.message}</p>}
        </Card>
      )}

      {/* Row 2 — Status/Priority/Coverage */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* TC by Status */}
        {(() => {
          const segments = [
            { label: 'Active', count: tc.byStatus.active, total: tc.total, color: 'bg-[var(--chart-2)]' },
            { label: 'Draft', count: tc.byStatus.draft, total: tc.total, color: 'bg-[var(--surface-400)]' },
            { label: 'Deprecated', count: tc.byStatus.deprecated, total: tc.total, color: 'bg-[#cf2d56]/40' },
          ];
          return (
            <Card>
              <SectionTitle>Test Cases by Status</SectionTitle>
              <StackedBar segments={segments} />
              <div className="mt-3 space-y-1">
                {segments.map(({ label, count, color }) => (
                  <div key={label} className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                    <span className="flex items-center gap-1.5">
                      <span className={`inline-block w-2 h-2 rounded-full ${color}`} />
                      {label}
                    </span>
                    <span className="font-medium text-[var(--foreground)]">{count}</span>
                  </div>
                ))}
              </div>
            </Card>
          );
        })()}

        {/* TC by Priority */}
        {(() => {
          const segments = [
            { label: 'Critical', count: tc.byPriority.critical, total: tc.total, color: 'bg-[#cf2d56]' },
            { label: 'High', count: tc.byPriority.high, total: tc.total, color: 'bg-[var(--chart-1)]' },
            { label: 'Medium', count: tc.byPriority.medium, total: tc.total, color: 'bg-[var(--chart-4)]' },
            { label: 'Low', count: tc.byPriority.low, total: tc.total, color: 'bg-[var(--surface-400)]' },
          ];
          return (
            <Card>
              <SectionTitle>Test Cases by Priority</SectionTitle>
              <StackedBar segments={segments} />
              <div className="mt-3 space-y-1">
                {segments.map(({ label, count, color }) => (
                  <div key={label} className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                    <span className="flex items-center gap-1.5">
                      <span className={`inline-block w-2 h-2 rounded-full ${color}`} />
                      {label}
                    </span>
                    <span className="font-medium text-[var(--foreground)]">{count}</span>
                  </div>
                ))}
              </div>
            </Card>
          );
        })()}

        {/* Test Coverage */}
        <Card>
          <SectionTitle>Test Coverage</SectionTitle>
          {coverage.activeTcCount === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] opacity-60">No manual or modified test cases.</p>
          ) : (
            <>
              <div className="flex items-end justify-between mb-2">
                <span className="text-2xl font-bold text-[var(--foreground)]">
                  {coverage.coveragePercent}%
                </span>
                <span className="text-xs text-[var(--muted-foreground)] opacity-60">
                  {coverage.coveredTcCount}/{coverage.activeTcCount} (auto / manual+modified)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
                <div
                  className="h-full bg-[var(--accent)] transition-all"
                  style={{ width: `${coverage.coveragePercent}%` }}
                />
              </div>
              <p className="text-xs text-[var(--muted-foreground)] mt-2 opacity-60">Deprecated and skipped test cases are excluded from coverage %.</p>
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
            <Link href={`/projects/${project.id}/test-runs`} className="text-xs text-[var(--accent)] hover:underline">
              View all →
            </Link>
          </div>
          {tr.recent.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] opacity-60">No test runs yet.</p>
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
                    className="block rounded-lg border border-[var(--border)] bg-[var(--surface-100)] p-3 hover:border-[var(--accent)] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-sm font-medium text-[var(--foreground)] truncate">{run.name}</span>
                      <span className={`shrink-0 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${RUN_STATUS_CLASS[run.status as TestRunStatus] ?? 'bg-[var(--surface-400)] text-[var(--muted-foreground)]'}`}>
                        {RUN_STATUS_LABEL[run.status as TestRunStatus] ?? run.status}
                      </span>
                    </div>
                    {total > 0 && (
                      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
                        <div className="bg-[var(--chart-2)]" style={{ width: `${passW}%` }} />
                        <div className="bg-[#cf2d56]" style={{ width: `${failW}%` }} />
                        <div className="bg-[var(--chart-4)]" style={{ width: `${skipW}%` }} />
                        <div className="bg-[var(--chart-1)]" style={{ width: `${errW}%` }} />
                      </div>
                    )}
                    <p className="text-xs text-[var(--muted-foreground)] mt-1 opacity-60">{total} TCs · {new Date(run.createdAt).toLocaleDateString()}</p>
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
            <Link href={`/projects/${project.id}/test-cases`} className="text-xs text-[var(--accent)] hover:underline">
              View all →
            </Link>
          </div>
          {tc.recentlyAdded.length === 0 ? (
            <p className="text-xs text-[var(--muted-foreground)] opacity-60">No test cases yet.</p>
          ) : (
            <div className="space-y-2">
              {tc.recentlyAdded.map((t) => (
                <Link
                  key={t.id}
                  href={`/projects/${project.id}/test-cases/${t.id}`}
                  className="block rounded-lg border border-[var(--border)] bg-[var(--surface-100)] p-3 hover:border-[var(--accent)] transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {t.refId && <span className="text-xs text-[var(--muted-foreground)] opacity-60 font-mono">{t.refId} </span>}
                      <span className="text-sm font-medium text-[var(--foreground)]">{t.title}</span>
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
                  <p className="text-xs text-[var(--muted-foreground)] mt-1 opacity-60">{new Date(t.createdAt).toLocaleDateString()}</p>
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
              {tr.passRateTrend.map((run) => (
                <div key={run.id} className="flex-1 flex flex-col items-center gap-1">
                  <span className="text-xs font-medium text-[var(--foreground)]">{run.passRate}%</span>
                  <div className="w-full flex items-end" style={{ height: '48px' }}>
                    <div
                      className="w-full rounded-t bg-[var(--chart-2)]"
                      style={{ height: `${run.passRate}%` }}
                      title={`${run.name}: ${run.passRate}%`}
                    />
                  </div>
                  <span className="text-xs text-[var(--muted-foreground)] opacity-60 text-center truncate w-full" title={run.name}>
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
                        <span className="text-[var(--foreground)] truncate">{f.name}</span>
                        <span className="text-[var(--muted-foreground)] opacity-60 shrink-0 ml-2">{f.testCaseCount}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
                        <div className="h-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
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
                        <span className="text-[var(--foreground)]">{w.assignedTo}</span>
                        <span className="text-[var(--muted-foreground)] opacity-60">{w.done}/{w.total}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-400)]">
                        <div className="h-full bg-[var(--chart-4)]" style={{ width: `${pct}%` }} />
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
