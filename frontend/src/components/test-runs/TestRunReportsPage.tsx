'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type {
  AllureReportOutcome,
  TestRunReportOverview,
  TestRunReportScenarioDetail,
  TestRunReportTreeNode,
  TestRunReportTreeView,
} from '@testsaurus/shared';
import { testRunsApi } from '@/lib/api/test-runs';
import { testRunReportsApi } from '@/lib/api/test-run-reports';
import DistributionChart from '@/components/projects/dashboard/views/DistributionChart';
import { ReportAttachmentButton } from '@/components/test-runs/ReportAttachmentButton';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const OUTCOMES: AllureReportOutcome[] = ['passed', 'failed', 'skipped', 'error'];

const OUTCOME_STYLE: Record<AllureReportOutcome, string> = {
  passed: 'bg-[var(--report-passed)]/15 text-[var(--report-passed)]',
  failed: 'bg-[var(--report-failed)]/15 text-[var(--report-failed)]',
  skipped: 'bg-[var(--report-skipped)]/15 text-[var(--report-skipped)]',
  error: 'bg-[var(--report-error)]/15 text-[var(--report-error)]',
};

const VIEW_TABS: { id: TestRunReportTreeView | 'overview'; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'suites', label: 'Suites' },
  { id: 'behaviors', label: 'Behaviors' },
  { id: 'packages', label: 'Packages' },
];

const UNGROUPED = '(root)';

function preferredListView(overview: TestRunReportOverview | null): TestRunReportTreeView {
  const named = (groups: TestRunReportOverview['suites'] | undefined) =>
    (groups ?? []).some((group) => group.name !== UNGROUPED);
  if (named(overview?.behaviors)) return 'behaviors';
  if (named(overview?.suites)) return 'suites';
  return 'suites';
}

function groupIdsNamed(nodes: TestRunReportTreeNode[], name: string): string[] {
  const ids: string[] = [];
  const walk = (list: TestRunReportTreeNode[], ancestors: string[]) => {
    for (const node of list) {
      if (node.kind !== 'group') continue;
      const fullName = node.path.length > 0 ? node.path.join(' / ') : node.name;
      if (node.name === name || fullName === name) ids.push(...ancestors, node.id);
      if (node.children) walk(node.children, [...ancestors, node.id]);
    }
  };
  walk(nodes, []);
  return ids;
}

function groupsContaining(nodes: TestRunReportTreeNode[], scenarioId: string): string[] {
  const found: string[] = [];
  const walk = (list: TestRunReportTreeNode[], ancestors: string[]): boolean => {
    for (const node of list) {
      if (node.kind === 'scenario' && (node.scenarioUuid === scenarioId || node.id === scenarioId)) {
        found.push(...ancestors);
        return true;
      }
      if (node.kind === 'group' && node.children && walk(node.children, [...ancestors, node.id])) return true;
    }
    return false;
  };
  walk(nodes, []);
  return found;
}

/** Wall-clock span, floored: 3755s → "1h 2min". Seconds stay only under a minute. */
export function formatReportDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}min` : `${hours}h`;
  if (minutes > 0) return seconds > 0 ? `${minutes}min ${seconds}s` : `${minutes}min`;
  return `${seconds}s`;
}

/**
 * Pass rate for the overview donut, matching Allure's status chart:
 * passed / (passed + failed), with skipped and error left out of the split.
 * 2 of 3 qualifying → "66.66%". No results → "—".
 */
export function formatPassRate(summary: { passed: number; failed: number; total: number }): string {
  if (!summary.total) return '—';
  if (!summary.passed) return '0%';
  const rate = summary.passed / (summary.passed + summary.failed);
  return `${Math.floor(rate * 10000) / 100}%`;
}

/** Per-scenario time, kept precise: 2353 → "2s 353ms". */
export function formatScenarioDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '—';
  const rounded = Math.round(ms);
  if (rounded < 1000) return `${rounded}ms`;
  const seconds = Math.floor(rounded / 1000);
  const millis = rounded % 1000;
  return millis > 0 ? `${seconds}s ${String(millis).padStart(3, '0')}ms` : `${seconds}s`;
}

const OUTCOME_FILL: Record<AllureReportOutcome, string> = {
  passed: 'var(--report-passed)',
  failed: 'var(--report-failed)',
  skipped: 'var(--report-skipped)',
  error: 'var(--report-error)',
};

function outcomeBarClass(outcome: AllureReportOutcome): string {
  return {
    passed: 'bg-[var(--report-passed)]',
    failed: 'bg-[var(--report-failed)]',
    skipped: 'bg-[var(--report-skipped)]',
    error: 'bg-[var(--report-error)]',
  }[outcome];
}

export default function TestRunReportsPage({ projectId, runId }: { projectId: number; runId: number }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-6xl px-6 py-8 text-sm text-[var(--muted-foreground)]">Loading report…</main>}>
      <TestRunReportsPageInner projectId={projectId} runId={runId} />
    </Suspense>
  );
}

function TestRunReportsPageInner({ projectId, runId }: { projectId: number; runId: number }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const buildParam = searchParams.get('build');
  const viewParam = (searchParams.get('view') ?? 'overview') as TestRunReportTreeView | 'overview';
  const q = searchParams.get('q') ?? '';
  const outcomeFilter = searchParams.get('outcome') as AllureReportOutcome | null;
  const tag = searchParams.get('tag') ?? '';
  const sort = (searchParams.get('sort') as 'name' | 'outcome' | 'duration') ?? 'name';
  const scenarioId = searchParams.get('scenario');
  const openGroup = searchParams.get('group');
  const attempt = searchParams.get('attempt') ?? undefined;

  const [runName, setRunName] = useState('');
  const [build, setBuild] = useState<number | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [overview, setOverview] = useState<TestRunReportOverview | null>(null);
  const [tree, setTree] = useState<Awaited<ReturnType<typeof testRunReportsApi.tree>>['data'] | null>(null);
  const [scenario, setScenario] = useState<TestRunReportScenarioDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const requestGen = useRef(0);

  const updateParams = useCallback(
    (patch: Record<string, string | null>, history: 'push' | 'replace' = 'push') => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '') params.delete(key);
        else params.set(key, value);
      }
      if (!params.get('build') && build != null) params.set('build', String(build));
      const href = `?${params.toString()}`;
      // Query updates stay on this page. The default navigation scroll jumps a long list back to the top.
      if (history === 'replace') router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    },
    [router, searchParams, build],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await testRunsApi.get(runId);
        const execRes = await testRunsApi.listExecutions(runId, { limit: 50 });
        if (cancelled) return;
        setRunName(res.data.name);
        const execs = (execRes.data ?? []).map((e) => ({ executionIndex: e.executionIndex, id: e.id }));
        const currentIdx = res.data.currentExecution?.executionIndex ?? execs[execs.length - 1]?.executionIndex ?? null;
        const parsed = buildParam ? Number(buildParam) : null;
        if (parsed != null && !Number.isFinite(parsed)) {
          setBuildError('Invalid build number.');
          return;
        }
        if (parsed == null && currentIdx != null) {
          updateParams({ build: String(currentIdx) }, 'replace');
          setBuild(currentIdx);
          return;
        }
        if (parsed != null && !execs.some((e) => e.executionIndex === parsed)) {
          setBuildError(`Build #${parsed} was not found for this run.`);
          return;
        }
        setBuild(parsed ?? currentIdx);
      } catch {
        if (!cancelled) setBuildError('Could not load test run.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [runId, buildParam]);

  useEffect(() => {
    if (build == null || buildError) return;
    const gen = ++requestGen.current;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const load = async () => {
      setLoading(true);
      try {
        const overviewRes = await testRunReportsApi.overview(projectId, runId, build);
        if (gen !== requestGen.current) return;
        setOverview(overviewRes.data);
        const status = overviewRes.data.status;
        if (status === 'queued' || status === 'processing') {
          pollTimer = setInterval(async () => {
            const poll = await testRunReportsApi.status(projectId, runId, build);
            if (gen !== requestGen.current) return;
            setOverview((prev) => (prev ? { ...prev, status: poll.data.status, diagnostic: poll.data.diagnostic } : prev));
            if (poll.data.status === 'ready' || poll.data.status === 'failed' || poll.data.status === 'unavailable') {
              if (pollTimer) clearInterval(pollTimer);
              const refreshed = await testRunReportsApi.overview(projectId, runId, build);
              if (gen === requestGen.current) setOverview(refreshed.data);
            }
          }, 2000);
        }

        if (viewParam !== 'overview' && overviewRes.data.status === 'ready') {
          const treeRes = await testRunReportsApi.tree(projectId, runId, viewParam, {
            build,
            q: q || undefined,
            outcome: outcomeFilter ?? undefined,
            tag: tag || undefined,
            sort,
          });
          if (gen === requestGen.current) setTree(treeRes.data);
        } else {
          setTree(null);
        }

        if (scenarioId && overviewRes.data.status === 'ready') {
          const detail = await testRunReportsApi.scenario(projectId, runId, build, scenarioId, attempt);
          if (gen === requestGen.current) setScenario(detail.data);
        } else {
          setScenario(null);
        }
      } finally {
        if (gen === requestGen.current) setLoading(false);
      }
    };

    void load();
    return () => {
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [projectId, runId, build, buildError, viewParam, q, outcomeFilter, tag, sort, scenarioId, attempt]);

  const status = overview?.status ?? 'queued';
  const summary = overview?.summary;

  const pieSegments = useMemo(() => {
    if (!summary?.total) return [];
    return OUTCOMES.filter((outcome) => summary[outcome] > 0).map((outcome) => ({
      key: outcome,
      label: outcome,
      count: summary[outcome],
      color: OUTCOME_FILL[outcome],
    }));
  }, [summary]);

  if (buildError) {
    return (
      <main className="mx-auto max-w-6xl px-6 py-8">
        <p className="mt-6 text-sm text-[var(--destructive)]" data-testid="report-build-error">{buildError}</p>
      </main>
    );
  }

  if (build == null) {
    return <main className="mx-auto max-w-6xl px-6 py-8 text-sm text-[var(--muted-foreground)]">Resolving build…</main>;
  }

  return (
    <main className="mx-auto max-w-6xl px-6 py-8" data-testid="test-run-reports-page">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href={`/projects/${projectId}/test-runs/${runId}?build=${build}`} className="text-xs text-[var(--primary)] underline-offset-4 hover:underline">
            Back to Build {build}
          </Link>
          <h1 className="text-xl font-semibold text-[var(--ink)]">{runName}</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Build {build}
            {overview?.startedAt ? ` · ${new Date(overview.startedAt).toLocaleString()}` : ''}
          </p>
        </div>
      </div>

      {(status === 'queued' || status === 'processing') && (
        <p className="mt-6 text-sm text-[var(--muted-foreground)]" data-testid="report-generating">
          Generating report…
        </p>
      )}

      {status === 'failed' && (
        <div className="mt-6 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--destructive)]/10 p-4 text-sm text-[var(--destructive)]" data-testid="report-failed">
          <p>{overview?.diagnostic ?? 'Report generation failed.'}</p>
          <Button className="mt-3" onClick={() => void testRunReportsApi.regenerate(projectId, runId, build).then(() => router.refresh())}>
            Retry generation
          </Button>
        </div>
      )}

      {status === 'unavailable' && (
        <div className="mt-8 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-6" data-testid="report-unavailable">
          <h2 className="text-base font-semibold text-[var(--ink)]">Allure report not available</h2>
          <p className="mt-2 max-w-xl text-sm text-[var(--muted-foreground)]">
            {overview?.diagnostic ?? 'This build has no retained Allure results. Test results stay on the build, without a report.'}
          </p>
        </div>
      )}

      {status === 'ready' && summary && (
        <>
          <nav className="mt-6 inline-flex flex-wrap gap-1 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-1" aria-label="Report views">
            {VIEW_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={cn(
                  'rounded-[var(--rounded-md)] px-3 py-1.5 text-sm font-medium',
                  (tab.id === 'overview' ? viewParam === 'overview' : viewParam === tab.id)
                    ? 'bg-[var(--surface-strong)] text-[var(--ink)]'
                    : 'text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)]',
                )}
                onClick={() => updateParams({
                  view: tab.id === 'overview' ? null : tab.id,
                  scenario: null,
                  q: null,
                  tag: null,
                  group: null,
                })}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          {viewParam === 'overview' && (
            <section className="mt-6 space-y-6" data-testid="report-overview">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] p-4">
                  <h2 className="text-sm font-semibold text-[var(--ink)]">Outcomes</h2>
                  {summary.total > 0 && (
                    <DistributionChart
                      segments={pieSegments}
                      donut
                      labelMode="none"
                      centerValue={formatPassRate(summary)}
                      centerLabel="passed"
                      ariaLabel={`Outcome split. ${OUTCOMES.map((outcome) => `${outcome} ${summary[outcome]}`).join(', ')}`}
                    />
                  )}
                  <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    {OUTCOMES.map((o) => (
                      <li key={o}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-2 text-left"
                          onClick={() => updateParams({ view: preferredListView(overview), outcome: summary[o] ? o : null, scenario: null })}
                        >
                          <span className={cn('rounded px-1.5 py-0.5 capitalize', OUTCOME_STYLE[o])}>{o}</span>
                          <span>{summary[o]}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm text-[var(--muted-foreground)]">Total scenarios: {summary.total}</p>
                </div>
                <div className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] p-4 text-sm">
                  <h2 className="font-semibold text-[var(--ink)]">Execution</h2>
                  <dl className="mt-2 space-y-1 text-[var(--muted-foreground)]">
                    <div>Workflow: {overview?.execution.workflowName ?? '—'}</div>
                    <div>Branch: {overview?.execution.branch ?? '—'}</div>
                    {overview?.durationMs != null && <div>Duration: {formatReportDuration(overview.durationMs)}</div>}
                    {overview?.executor && typeof overview.executor.name === 'string' && <div>Executor: {overview.executor.name}</div>}
                  </dl>
                  {overview?.environment && (
                    <>
                      <h3 className="mt-4 font-semibold text-[var(--ink)]">Environment</h3>
                      <dl className="mt-1 max-h-40 overflow-auto space-y-0.5">
                        {Object.entries(overview.environment).map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-2">
                            <dt>{k}</dt>
                            <dd className="text-[var(--muted-foreground)]">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  )}
                </div>
              </div>
              <GroupBars
                title="Suites"
                groups={overview?.suites ?? []}
                onOpen={(name) => updateParams({ view: 'suites', group: name, q: null, tag: null, scenario: null })}
              />
              <GroupBars
                title="Behaviors"
                groups={overview?.behaviors ?? []}
                onOpen={(name) => updateParams({ view: 'behaviors', group: name, q: null, tag: null, scenario: null })}
              />
            </section>
          )}

          {viewParam !== 'overview' && (
            <section className="mt-6 grid gap-4 lg:grid-cols-2" data-testid="report-explorer">
              <div className={cn('space-y-3', scenarioId && 'hidden lg:block')}>
                <div className="flex flex-wrap gap-2">
                  <input
                    className="min-w-[12rem] flex-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-100)] px-2 py-1 text-sm"
                    placeholder="Search scenarios"
                    value={q}
                    onChange={(e) => updateParams({ q: e.target.value || null }, 'replace')}
                  />
                  <input
                    className="w-28 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-100)] px-2 py-1 text-sm"
                    placeholder="Tag"
                    value={tag}
                    aria-label="Filter by tag"
                    onChange={(e) => updateParams({ tag: e.target.value || null }, 'replace')}
                  />
                  <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by outcome">
                    {OUTCOMES.map((outcome) => {
                      const selected = outcomeFilter === outcome;
                      return (
                        <button
                          key={outcome}
                          type="button"
                          aria-pressed={selected}
                          className={cn(
                            'rounded-[var(--rounded-md)] border border-[var(--hairline)] px-2 py-1 text-xs capitalize',
                            selected ? OUTCOME_STYLE[outcome] : 'text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)]',
                          )}
                          onClick={() => updateParams({ outcome: selected ? null : outcome })}
                        >
                          {outcome} {tree?.counts?.[outcome] ?? 0}
                        </button>
                      );
                    })}
                  </div>
                  <select
                    className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-100)] px-2 py-1 text-sm"
                    value={sort}
                    aria-label="Sort scenarios"
                    onChange={(e) => updateParams({ sort: e.target.value === 'name' ? null : e.target.value })}
                  >
                    <option value="name">Name</option>
                    <option value="outcome">Outcome</option>
                    <option value="duration">Duration</option>
                  </select>
                </div>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Showing {tree?.filtered ?? 0} of {tree?.total ?? 0}
                </p>
                <div className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)]">
                  <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_4.75rem] gap-3 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-xs font-medium text-[var(--muted-foreground)]">
                    <span>Name</span>
                    <span className="text-right">Duration</span>
                    <span className="text-right">Status</span>
                  </div>
                  {tree && tree.filtered === 0 ? (
                    <p className="px-3 py-6 text-sm text-[var(--muted-foreground)]">
                      {outcomeFilter ? `No ${outcomeFilter} scenarios.` : 'No scenarios match.'}
                    </p>
                  ) : (
                    <ReportTree
                      nodes={tree?.nodes ?? []}
                      scenarioId={scenarioId}
                      openGroupName={openGroup}
                      onSelect={(uuid) => updateParams({ scenario: uuid, attempt: null })}
                    />
                  )}
                </div>
              </div>
              <div className={cn('self-start rounded-[var(--rounded-lg)] border border-[var(--hairline)] p-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto', !scenarioId && 'hidden lg:block')}>
                {scenarioId && (
                  <button
                    type="button"
                    className="mb-3 text-sm text-[var(--accent)] lg:hidden"
                    onClick={() => updateParams({ scenario: null, attempt: null })}
                  >
                    Back to list
                  </button>
                )}
                {!scenario && (
                  <p className="text-sm text-[var(--muted-foreground)]">Select a scenario to inspect steps and attachments.</p>
                )}
                {scenario && (
                  <ScenarioPanel
                    scenario={scenario}
                    projectId={projectId}
                    runId={runId}
                    build={build}
                    onAttempt={(uuid) => updateParams({ attempt: uuid, scenario: uuid })}
                    onTag={(value) => updateParams({ tag: value })}
                  />
                )}
              </div>
            </section>
          )}
        </>
      )}

      {loading && status === 'ready' && <p className="mt-4 text-xs text-[var(--muted-foreground)]">Refreshing…</p>}
    </main>
  );
}

function scenarioTags(labels: { name: string; value: string }[]): string[] {
  const tags: string[] = [];
  for (const label of labels) {
    if (label.name !== 'tag') continue;
    const value = label.value.trim();
    if (value && !tags.includes(value)) tags.push(value);
  }
  return tags;
}

function ScenarioPanel({
  scenario,
  projectId,
  runId,
  build,
  onAttempt,
  onTag,
}: {
  scenario: TestRunReportScenarioDetail;
  projectId: number;
  runId: number;
  build: number;
  onAttempt: (uuid: string) => void;
  onTag: (tag: string) => void;
}) {
  const tags = scenarioTags(scenario.labels);
  return (
    <div className="space-y-3 text-sm" data-testid="report-scenario">
      <div className="flex flex-wrap items-start gap-2">
        <h2 className="min-w-0 break-words text-base font-semibold text-[var(--ink)]">{scenario.name}</h2>
        <span className={cn('rounded px-1.5 py-0.5 capitalize', OUTCOME_STYLE[scenario.outcome])}>{scenario.outcome}</span>
        <span className="text-xs tabular-nums text-[var(--muted-foreground)]">{formatScenarioDuration(scenario.durationMs)}</span>
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-[var(--muted-foreground)]">Tags</span>
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              className="rounded-full border border-[var(--hairline)] bg-[var(--canvas-soft)] px-2 py-0.5 text-xs text-[var(--ink)]"
              onClick={() => onTag(tag)}
            >
              {tag}
            </button>
          ))}
        </div>
      )}
      {scenario.attempts.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {scenario.attempts.map((a) => (
            <button key={a.uuid} type="button" className="rounded border border-[var(--hairline)] px-2 py-0.5 text-xs" onClick={() => onAttempt(a.uuid)}>
              Attempt {a.uuid.slice(0, 8)}
            </button>
          ))}
        </div>
      )}
      {scenario.statusMessage && (
        <pre className="overflow-auto rounded bg-[var(--destructive)]/10 p-2 text-xs text-[var(--destructive)]">{scenario.statusMessage}</pre>
      )}
      {scenario.setup.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Setup</h3>
          <StepList steps={scenario.setup} depth={0} projectId={projectId} runId={runId} />
        </section>
      )}
      {scenario.parameters.length > 0 && (
        <table className="w-full text-xs">
          <tbody>
            {scenario.parameters.map((p) => (
              <tr key={p.name} className="border-b border-[var(--hairline)]">
                <td className="py-1 pr-2 font-medium">{p.name}</td>
                <td className="py-1 text-[var(--muted-foreground)]">{p.value ?? (p.mode === 'masked' ? '••••' : '—')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Steps</h3>
        <StepList steps={scenario.steps} depth={0} projectId={projectId} runId={runId} />
      </section>
      {scenario.teardown.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Teardown</h3>
          <StepList steps={scenario.teardown} depth={0} projectId={projectId} runId={runId} />
        </section>
      )}
      {scenario.links.length > 0 && (
        <ul className="space-y-1">
          {scenario.links.map((link) => (
            <li key={`${link.type ?? ''}-${link.url}`}>
              <a className="text-[var(--accent)] underline-offset-2 hover:underline" href={link.url} target="_blank" rel="noopener noreferrer">
                {link.name || link.url}
              </a>
            </li>
          ))}
        </ul>
      )}
      {scenario.attachments.length > 0 && (
        <ul className="space-y-1">
          {scenario.attachments.map((a) => (
            <li key={a.id}>
              <ReportAttachmentButton attachment={a} projectId={projectId} runId={runId} />
            </li>
          ))}
        </ul>
      )}
      {scenario.testCaseId && (
        <Link className="text-[var(--accent)] underline-offset-2 hover:underline" href={`/projects/${projectId}/test-runs/${runId}/test-cases/${scenario.testCaseId}?build=${build}`}>
          Open Testsaurus case
        </Link>
      )}
    </div>
  );
}

function GroupBars({
  title,
  groups,
  onOpen,
}: {
  title: string;
  groups: TestRunReportOverview['suites'];
  onOpen: (name: string) => void;
}) {
  if (!groups.length) return null;
  const named = groups.filter((group) => group.name !== UNGROUPED);
  const ungrouped = groups.find((group) => group.name === UNGROUPED);
  const noun = title.toLowerCase();
  if (!named.length) return null;

  return (
    <div>
      <h2 className="text-sm font-semibold text-[var(--ink)]">{title}</h2>
      <ul className="mt-2 space-y-2">
        {named.map((group) => (
          <li key={group.name}>
            <button
              type="button"
              className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2 text-left text-sm hover:bg-[var(--canvas-soft)]"
              onClick={() => onOpen(group.name)}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words">{group.name}</span>
                <span className="shrink-0 text-[var(--muted-foreground)]">{group.counts.total}</span>
              </span>
              <span className="mt-2 flex h-2 overflow-hidden rounded-full bg-[var(--canvas-soft)]">
                {OUTCOMES.filter((outcome) => group.counts[outcome] > 0).map((outcome) => (
                  <span
                    key={outcome}
                    className={outcomeBarClass(outcome)}
                    style={{ width: `${(group.counts[outcome] / group.counts.total) * 100}%` }}
                  />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {ungrouped && (
        <p className="mt-2 text-sm text-[var(--muted-foreground)]">
          {ungrouped.counts.total} more {ungrouped.counts.total === 1 ? 'scenario is' : 'scenarios are'} not in a {noun === 'suites' ? 'suite' : 'behavior'}.
        </p>
      )}
    </div>
  );
}

function ReportTree({
  nodes,
  scenarioId,
  openGroupName,
  onSelect,
}: {
  nodes: TestRunReportTreeNode[];
  scenarioId: string | null;
  openGroupName: string | null;
  onSelect: (uuid: string) => void;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const scrolledGroup = useRef<string | null>(null);
  useEffect(() => {
    const groupIds = [
      ...(scenarioId ? groupsContaining(nodes, scenarioId) : []),
      ...(openGroupName ? groupIdsNamed(nodes, openGroupName) : []),
    ];
    if (!groupIds.length) return;
    setOpenGroups((current) => {
      if (groupIds.every((id) => current[id])) return current;
      const next = { ...current };
      for (const id of groupIds) next[id] = true;
      return next;
    });
  }, [scenarioId, openGroupName, nodes]);
  useEffect(() => {
    if (!openGroupName || scrolledGroup.current === openGroupName) return;
    const id = groupIdsNamed(nodes, openGroupName).at(-1);
    if (!id || openGroups[id] !== true) return;
    const button = document.querySelector(`[data-report-group="${CSS.escape(id)}"]`);
    // 'nearest' stops with the header on the bottom edge, so the open rows stay off screen.
    button?.scrollIntoView({ block: 'start' });
    scrolledGroup.current = openGroupName;
  }, [openGroupName, nodes, openGroups]);

  return (
    <ReportTreeNodes
      nodes={nodes}
      scenarioId={scenarioId}
      onSelect={onSelect}
      depth={0}
      openGroups={openGroups}
      onToggle={(id) => setOpenGroups((current) => ({ ...current, [id]: !current[id] }))}
    />
  );
}

function ReportTreeNodes({
  nodes,
  scenarioId,
  onSelect,
  depth,
  openGroups,
  onToggle,
}: {
  nodes: TestRunReportTreeNode[];
  scenarioId: string | null;
  onSelect: (uuid: string) => void;
  depth: number;
  openGroups: Record<string, boolean>;
  onToggle: (id: string) => void;
}) {
  const visible = depth === 0 && nodes.length === 1 && nodes[0]?.kind === 'group' && nodes[0].name === UNGROUPED
    ? nodes[0].children ?? []
    : nodes;

  return (
    <ul>
      {visible.map((node) => (
        <li key={node.id} className="border-b border-[var(--hairline)] last:border-b-0">
          {node.kind === 'group' ? (
            <div>
              <button
                type="button"
                data-report-group={node.id}
                aria-expanded={openGroups[node.id] === true}
                className="grid w-full grid-cols-[minmax(0,1fr)_7.5rem_4.75rem] items-start gap-3 border-b border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2 text-left text-sm font-medium text-[var(--ink)]"
                onClick={() => onToggle(node.id)}
              >
                <span className="flex min-w-0 items-start gap-2" style={{ paddingLeft: depth * 12 }}>
                  <span
                    className={cn(
                      'mt-1.5 inline-block h-1.5 w-1.5 shrink-0 border-r border-b border-[var(--ink)]',
                      openGroups[node.id] ? 'rotate-45' : '-rotate-45',
                    )}
                    aria-hidden
                  />
                  <span className="min-w-0 break-words">{node.name === UNGROUPED ? 'Ungrouped' : node.name}</span>
                </span>
                <span />
                <span className="pt-0.5 text-right text-xs font-normal text-[var(--muted-foreground)]">{node.counts?.total ?? node.children?.length ?? 0}</span>
              </button>
              {openGroups[node.id] && node.children && node.children.length > 0 && (
                <ReportTreeNodes
                  nodes={node.children}
                  scenarioId={scenarioId}
                  onSelect={onSelect}
                  depth={depth + 1}
                  openGroups={openGroups}
                  onToggle={onToggle}
                />
              )}
            </div>
          ) : (
            <button
              type="button"
                className={cn(
                'grid w-full grid-cols-[minmax(0,1fr)_7.5rem_4.75rem] items-start gap-3 px-3 py-2 text-left text-sm',
                scenarioId === node.scenarioUuid ? 'bg-[var(--surface-strong)]' : 'hover:bg-[var(--canvas-soft)]',
              )}
              onClick={() => onSelect(node.scenarioUuid ?? node.id)}
            >
              <span className="min-w-0 break-words" style={{ paddingLeft: depth * 12 }}>{node.name}</span>
              <span className="pt-0.5 text-right text-xs tabular-nums text-[var(--muted-foreground)]">{formatScenarioDuration(node.durationMs)}</span>
              {node.outcome ? (
                <span className={cn('mt-0.5 justify-self-end rounded px-1.5 py-0.5 text-xs capitalize', OUTCOME_STYLE[node.outcome])}>{node.outcome}</span>
              ) : <span />}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function stepDuration(step: TestRunReportScenarioDetail['steps'][number]): string | null {
  if (step.start == null || step.stop == null) return null;
  return formatScenarioDuration(step.stop - step.start);
}

function StepList({
  steps,
  depth,
  projectId,
  runId,
}: {
  steps: TestRunReportScenarioDetail['steps'];
  depth: number;
  projectId: number;
  runId: number;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <ul className="divide-y divide-[var(--hairline)]">
      {steps.map((step, idx) => {
        const key = `${depth}-${idx}-${step.name}`;
        const failed = step.status === 'failed' || step.status === 'error';
        const detailCount = (step.parameters?.length ?? 0) + (step.attachments?.length ?? 0) + (step.steps?.length ?? 0);
        const expanded = open[key] ?? failed;
        const duration = stepDuration(step);
        return (
          <li key={key} className="py-1">
            <button
              type="button"
              className="flex w-full items-start justify-between gap-3 text-left"
              aria-expanded={expanded}
              onClick={() => setOpen((s) => ({ ...s, [key]: !expanded }))}
            >
              <span className="min-w-0">
                <span className="block">{step.name}</span>
                {!expanded && detailCount > 0 && (
                  <span className="block text-xs text-[var(--muted-foreground)]">
                    {detailCount === 1 ? '1 detail' : `${detailCount} details`}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {duration && <span className="text-xs tabular-nums text-[var(--muted-foreground)]">{duration}</span>}
                <span className="text-xs capitalize text-[var(--muted-foreground)]">{String(step.status)}</span>
              </span>
            </button>
            {expanded && (
              <div className="mt-1 space-y-2 border-l border-[var(--hairline)] pl-3">
                {step.parameters?.map((param) => (
                  <div key={param.name} className="text-xs">
                    <div className="font-medium text-[var(--ink)]">{param.name}</div>
                    <pre className="mt-0.5 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[var(--muted-foreground)]">
                      {param.value ?? (param.mode === 'masked' ? '••••' : '—')}
                    </pre>
                  </div>
                ))}
                {step.message && (
                  <pre className="overflow-auto rounded bg-[var(--destructive)]/10 p-2 text-xs text-[var(--destructive)]">{step.message}</pre>
                )}
                {step.attachments && step.attachments.length > 0 && (
                  <ul className="space-y-1">
                    {step.attachments.map((attachment) => (
                      <li key={attachment.id}>
                        <ReportAttachmentButton attachment={attachment} projectId={projectId} runId={runId} />
                      </li>
                    ))}
                  </ul>
                )}
                {step.steps && step.steps.length > 0 && (
                  <StepList steps={step.steps} depth={depth + 1} projectId={projectId} runId={runId} />
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
