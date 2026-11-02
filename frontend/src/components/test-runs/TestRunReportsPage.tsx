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
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';

const OUTCOMES: AllureReportOutcome[] = ['passed', 'failed', 'broken', 'skipped', 'unknown'];

const OUTCOME_STYLE: Record<AllureReportOutcome, string> = {
  passed: 'bg-[var(--report-passed)]/15 text-[var(--report-passed)]',
  failed: 'bg-[var(--report-failed)]/15 text-[var(--report-failed)]',
  broken: 'bg-[var(--report-broken)]/15 text-[var(--report-broken)]',
  skipped: 'bg-[var(--report-skipped)]/15 text-[var(--report-skipped)]',
  unknown: 'bg-[var(--report-unknown)]/15 text-[var(--report-unknown)]',
};

const VIEW_TABS: { id: TestRunReportTreeView | 'overview'; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'suites', label: 'Suites' },
  { id: 'behaviors', label: 'Behaviors' },
  { id: 'packages', label: 'Packages' },
];

function outcomeBarClass(outcome: AllureReportOutcome): string {
  return {
    passed: 'bg-[var(--report-passed)]',
    failed: 'bg-[var(--report-failed)]',
    broken: 'bg-[var(--report-broken)]',
    skipped: 'bg-[var(--report-skipped)]',
    unknown: 'bg-[var(--report-unknown)]',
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
  const attempt = searchParams.get('attempt') ?? undefined;

  const [runName, setRunName] = useState('');
  const [executions, setExecutions] = useState<{ executionIndex: number; id: number }[]>([]);
  const [currentBuild, setCurrentBuild] = useState<number | null>(null);
  const [build, setBuild] = useState<number | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [overview, setOverview] = useState<TestRunReportOverview | null>(null);
  const [tree, setTree] = useState<Awaited<ReturnType<typeof testRunReportsApi.tree>>['data'] | null>(null);
  const [scenario, setScenario] = useState<TestRunReportScenarioDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const requestGen = useRef(0);

  const replaceParams = useCallback(
    (patch: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value == null || value === '') params.delete(key);
        else params.set(key, value);
      }
      if (!params.get('build') && build != null) params.set('build', String(build));
      router.replace(`?${params.toString()}`);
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
        setExecutions(execs);
        const currentIdx = res.data.currentExecution?.executionIndex ?? execs[execs.length - 1]?.executionIndex ?? null;
        setCurrentBuild(currentIdx);
        const parsed = buildParam ? Number(buildParam) : null;
        if (parsed != null && !Number.isFinite(parsed)) {
          setBuildError('Invalid build number.');
          return;
        }
        if (parsed == null && currentIdx != null) {
          replaceParams({ build: String(currentIdx) });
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
            offset: 0,
            limit: 100,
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

  const chartSegments = useMemo(() => {
    if (!summary?.total) return [];
    return OUTCOMES.filter((o) => summary[o] > 0).map((o) => ({
      outcome: o,
      width: `${(summary[o] / summary.total) * 100}%`,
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
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm text-[var(--muted-foreground)]" htmlFor="report-build-select">Build</label>
          <select
            id="report-build-select"
            className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 text-sm"
            value={build}
            onChange={(e) => replaceParams({ build: e.target.value, scenario: null, attempt: null })}
          >
            {executions.map((e) => (
              <option key={e.id} value={e.executionIndex}>
                Build {e.executionIndex}{currentBuild === e.executionIndex ? ' (current)' : ''}
              </option>
            ))}
          </select>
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
                onClick={() => replaceParams({ view: tab.id === 'overview' ? null : tab.id, scenario: null })}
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
                  <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-[var(--canvas-soft)]">
                    {chartSegments.map((seg) => (
                      <div key={seg.outcome} className={outcomeBarClass(seg.outcome)} style={{ width: seg.width }} title={seg.outcome} />
                    ))}
                  </div>
                  <ul className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    {OUTCOMES.map((o) => (
                      <li key={o}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between gap-2 text-left"
                          onClick={() => replaceParams({ view: 'suites', outcome: summary[o] ? o : null, scenario: null })}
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
                    <div>Commit: {overview?.execution.commit ?? '—'}</div>
                    {overview?.durationMs != null && <div>Duration: {Math.round(overview.durationMs / 1000)}s</div>}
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
                onOpen={(name) => replaceParams({ view: 'suites', q: name, scenario: null })}
              />
              <GroupBars
                title="Behaviors"
                groups={overview?.behaviors ?? []}
                onOpen={(name) => replaceParams({ view: 'behaviors', q: name, scenario: null })}
              />
            </section>
          )}

          {viewParam !== 'overview' && (
            <section className="mt-6 grid gap-4 lg:grid-cols-2" data-testid="report-explorer">
              <div className={cn('space-y-3', scenarioId && 'hidden lg:block')}>
                <div className="flex flex-wrap gap-2">
                  <input
                    className="min-w-[12rem] flex-1 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 text-sm"
                    placeholder="Search scenarios"
                    value={q}
                    onChange={(e) => replaceParams({ q: e.target.value || null })}
                  />
                  <input
                    className="w-28 rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 text-sm"
                    placeholder="Tag"
                    value={tag}
                    aria-label="Filter by tag"
                    onChange={(e) => replaceParams({ tag: e.target.value || null })}
                  />
                  <select
                    className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 text-sm"
                    value={outcomeFilter ?? ''}
                    aria-label="Filter by outcome"
                    onChange={(e) => replaceParams({ outcome: e.target.value || null })}
                  >
                    <option value="">All outcomes</option>
                    {OUTCOMES.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                  <select
                    className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface)] px-2 py-1 text-sm"
                    value={sort}
                    aria-label="Sort scenarios"
                    onChange={(e) => replaceParams({ sort: e.target.value === 'name' ? null : e.target.value })}
                  >
                    <option value="name">Name</option>
                    <option value="outcome">Outcome</option>
                    <option value="duration">Duration</option>
                  </select>
                </div>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Showing {tree?.filtered ?? 0} of {tree?.total ?? 0}
                </p>
                <ReportTree
                  nodes={tree?.nodes ?? []}
                  scenarioId={scenarioId}
                  onSelect={(uuid) => replaceParams({ scenario: uuid, attempt: null })}
                />
              </div>
              <div className={cn('rounded-[var(--rounded-lg)] border border-[var(--hairline)] p-4', !scenarioId && 'hidden lg:block')}>
                {scenarioId && (
                  <button
                    type="button"
                    className="mb-3 text-sm text-[var(--accent)] lg:hidden"
                    onClick={() => replaceParams({ scenario: null, attempt: null })}
                  >
                    Back to list
                  </button>
                )}
                {!scenario && (
                  <p className="text-sm text-[var(--muted-foreground)]">Select a scenario to inspect steps and attachments.</p>
                )}
                {scenario && (
                  <ScenarioPanel scenario={scenario} projectId={projectId} runId={runId} build={build} onAttempt={(uuid) => replaceParams({ attempt: uuid, scenario: uuid })} />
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

function ScenarioPanel({
  scenario,
  projectId,
  runId,
  build,
  onAttempt,
}: {
  scenario: TestRunReportScenarioDetail;
  projectId: number;
  runId: number;
  build: number;
  onAttempt: (uuid: string) => void;
}) {
  return (
    <div className="space-y-3 text-sm" data-testid="report-scenario">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold text-[var(--ink)]">{scenario.name}</h2>
        <span className={cn('rounded px-1.5 py-0.5 capitalize', OUTCOME_STYLE[scenario.outcome])}>{scenario.outcome}</span>
      </div>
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
          <StepList steps={scenario.setup} depth={0} />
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
        <StepList steps={scenario.steps} depth={0} />
      </section>
      {scenario.teardown.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">Teardown</h3>
          <StepList steps={scenario.teardown} depth={0} />
        </section>
      )}
      {scenario.labels.length > 0 && (
        <p className="text-xs text-[var(--muted-foreground)]">
          {scenario.labels.map((label) => `${label.name}: ${label.value}`).join(' · ')}
        </p>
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
              <a
                className="text-[var(--accent)] underline-offset-2 hover:underline"
                href={testRunReportsApi.attachmentUrl(projectId, runId, a.id, a.previewable)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {a.name}
              </a>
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
  return (
    <div>
      <h2 className="text-sm font-semibold text-[var(--ink)]">{title}</h2>
      <ul className="mt-2 space-y-2">
        {groups.slice(0, 10).map((group) => (
          <li key={group.name}>
            <button
              type="button"
              className="w-full rounded-[var(--rounded-md)] border border-[var(--hairline)] px-3 py-2 text-left text-sm hover:bg-[var(--canvas-soft)]"
              onClick={() => onOpen(group.name)}
            >
              <span className="flex items-center justify-between gap-2">
                <span>{group.name}</span>
                <span className="text-[var(--muted-foreground)]">{group.counts.total}</span>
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
    </div>
  );
}

function ReportTree({
  nodes,
  scenarioId,
  onSelect,
  depth = 0,
}: {
  nodes: TestRunReportTreeNode[];
  scenarioId: string | null;
  onSelect: (uuid: string) => void;
  depth?: number;
}) {
  return (
    <ul className={cn('space-y-1', depth === 0 && 'max-h-[32rem] overflow-auto')}>
      {nodes.map((node) => (
        <li key={node.id} style={{ paddingLeft: depth ? 12 : 0 }}>
          {node.kind === 'group' ? (
            <div>
              <div className="flex items-center justify-between px-2 py-1 text-sm font-medium text-[var(--ink)]">
                <span>{node.name}</span>
                {node.counts && (
                  <span className="text-xs text-[var(--muted-foreground)]">{node.counts.total}</span>
                )}
              </div>
              {node.children && node.children.length > 0 && (
                <ReportTree nodes={node.children} scenarioId={scenarioId} onSelect={onSelect} depth={depth + 1} />
              )}
            </div>
          ) : (
            <button
              type="button"
              className={cn(
                'flex w-full items-center justify-between rounded-[var(--rounded-md)] px-2 py-1.5 text-left text-sm',
                scenarioId === node.scenarioUuid ? 'bg-[var(--surface-strong)]' : 'hover:bg-[var(--canvas-soft)]',
              )}
              onClick={() => onSelect(node.scenarioUuid ?? node.id)}
            >
              <span>{node.name}</span>
              {node.outcome && <span className={cn('rounded px-1 text-xs capitalize', OUTCOME_STYLE[node.outcome])}>{node.outcome}</span>}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function StepList({ steps, depth }: { steps: TestRunReportScenarioDetail['steps']; depth: number }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <ul className="space-y-1">
      {steps.map((step, idx) => {
        const key = `${depth}-${idx}-${step.name}`;
        const failed = step.status === 'failed' || step.status === 'broken';
        const expanded = open[key] ?? failed;
        return (
          <li key={key} className="border-l border-[var(--hairline)] pl-2">
            <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setOpen((s) => ({ ...s, [key]: !expanded }))}>
              <span>{step.name}</span>
              <span className="text-xs capitalize text-[var(--muted-foreground)]">{String(step.status)}</span>
            </button>
            {expanded && step.steps && step.steps.length > 0 && <StepList steps={step.steps} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}
