'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Circle,
  CircleDot,
  Clock3,
  Code2,
  FileCode2,
  GitBranch,
  GitPullRequest,
  Info,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { TestRun, TestRunExecution, TestRunItem } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { testRunsApi } from '@/lib/api/test-runs';
import TestRunPageTabs from './TestRunPageTabs';

type RepairCase = {
  id: string;
  ref: string;
  title: string;
  path: string;
  tag: string;
  error: string;
  source: 'run' | 'sample';
};

type RepairPhase = 'idle' | 'context' | 'checkout' | 'reproduce' | 'inspect' | 'patch' | 'validate' | 'ready';

const PHASES: { id: Exclude<RepairPhase, 'idle' | 'ready'>; label: string; description: string }[] = [
  { id: 'context', label: 'Gather failure context', description: 'Read the failed scenarios, step output, and attachments.' },
  { id: 'checkout', label: 'Prepare repository', description: 'Check out the automation commit recorded by this run.' },
  { id: 'reproduce', label: 'Reproduce failures', description: 'Run only the affected scenarios with their original data profile.' },
  { id: 'inspect', label: 'Inspect automation code', description: 'Trace failures to their step definitions and page objects.' },
  { id: 'patch', label: 'Propose a repair', description: 'Prepare the smallest change that preserves the scenario intent.' },
  { id: 'validate', label: 'Verify the change', description: 'Rerun the affected scenarios and relevant checks.' },
];

const SAMPLE_CASES: RepairCase[] = [
  {
    id: 'sample-6185',
    ref: 'TC-6185',
    title: 'Public report is visible to other Team Leads under All Reports',
    path: 'tests/steps/web/cs_report_steps.py',
    tag: 'report_visibility',
    error: 'The shared report was not found in All Reports after switching to the Team Lead session.',
    source: 'sample',
  },
  {
    id: 'sample-31201',
    ref: 'TC-31201',
    title: 'Create case - multiple previous cases with latest selected by default',
    path: 'tests/steps/web/previous_cases_steps.py',
    tag: 'previous_cases',
    error: 'The latest previous case was not selected when the case form opened.',
    source: 'sample',
  },
  {
    id: 'sample-32666',
    ref: 'TC-32666',
    title: 'Team Lead can access dashboard',
    path: 'tests/steps/web/cs_dashboard_steps.py',
    tag: 'dashboard_access',
    error: 'The dashboard did not show its expected page heading for the Team Lead session.',
    source: 'sample',
  },
];

const PHASE_ORDER: RepairPhase[] = ['idle', ...PHASES.map((phase) => phase.id), 'ready'];

function buildRepairCases(items: TestRunItem[]): RepairCase[] {
  const failedItems = items.filter((item) => item.executionStatus === 'failed' || item.executionStatus === 'error');
  if (!failedItems.length) return SAMPLE_CASES;

  return failedItems.map((item) => {
    const testCase = item.testCase;
    const ref = testCase?.refId ?? item.tcRefId ?? `CASE-${item.testCaseId}`;
    const path = ref === 'TC-6185'
      ? 'tests/steps/web/cs_report_steps.py'
      : ref === 'TC-31201'
        ? 'tests/steps/web/previous_cases_steps.py'
        : ref === 'TC-32666'
          ? 'tests/steps/web/cs_dashboard_steps.py'
          : 'tests/features/';
    const stepFailure = item.stepStatuses?.find((step) => step.status === 'failed' || step.status === 'error');
    const diagnostic = item.errorLog?.trim() || stepFailure?.message?.trim();

    return {
      id: `run-${item.id}`,
      ref,
      title: item.snapshotTitle ?? testCase?.title ?? 'Failed scenario',
      path,
      tag: ref === 'TC-6185' ? 'report_visibility' : ref === 'TC-31201' ? 'previous_cases' : ref === 'TC-32666' ? 'dashboard_access' : 'failed_scenario',
      error: diagnostic?.split('\n')[0] ?? `This scenario finished with ${item.executionStatus}. Inspect its step evidence to diagnose the failure.`,
      source: 'run',
    };
  });
}

function PhaseIcon({ phase, current }: { phase: RepairPhase; current: RepairPhase }) {
  const phaseIndex = PHASE_ORDER.indexOf(phase);
  const currentIndex = PHASE_ORDER.indexOf(current);
  if (current === 'ready' || phaseIndex < currentIndex) return <CheckCircle2 aria-hidden="true" className="text-[var(--success-ink)]" />;
  if (phase === current) return <LoaderCircle aria-hidden="true" className="animate-spin text-[var(--accent)]" />;
  return <Circle aria-hidden="true" className="text-[var(--muted-foreground)]" />;
}

function PreviewCaseRow({
  item,
  selected,
  disabled,
  onToggle,
}: {
  item: RepairCase;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={selected}
      className={`w-full rounded-[var(--rounded-md)] border p-3 text-left transition-colors disabled:cursor-default ${selected ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5' : 'border-[var(--hairline)] bg-[var(--surface-card)] hover:bg-[var(--canvas-soft)]'}`}
      data-testid={`repair-case-${item.ref}`}
    >
      <span className="flex items-start gap-3">
        <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-primary)]' : 'border-[var(--hairline-strong)] text-transparent'}`}>
          {selected && <Check aria-hidden="true" className="size-3" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-[var(--muted-foreground)]">{item.ref}</span>
            <Badge variant="outline">Failed</Badge>
          </span>
          <span className="mt-1 block text-sm font-medium text-[var(--foreground)]">{item.title}</span>
          <span className="mt-1 block line-clamp-2 text-xs leading-relaxed text-[var(--muted-foreground)]">{item.error}</span>
          <span className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <Code2 aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate font-mono">{item.path}</span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 rounded bg-[var(--surface-200)] px-1.5 py-0.5 font-mono">@{item.tag}</span>
          </span>
        </span>
      </span>
    </button>
  );
}

function ActivityLine({ phase, current }: { phase: RepairPhase; current: RepairPhase }) {
  const phaseIndex = PHASE_ORDER.indexOf(phase);
  const currentIndex = PHASE_ORDER.indexOf(current);
  const visible = current !== 'idle' && (current === 'ready' || phaseIndex <= currentIndex);
  if (!visible) return null;

  const details: Record<RepairPhase, string> = {
    idle: '',
    context: 'Collected failed cases, step messages, and available attachments.',
    checkout: 'Prepared a clean checkout at the execution commit.',
    reproduce: 'Started the selected pytest-bdd scenarios with the run data profile.',
    inspect: 'Traced each scenario to its step definition and related page object.',
    patch: 'Prepared a small selector and wait-condition change for review.',
    validate: 'Ran the selected scenarios and checked the patch for skipped assertions.',
    ready: 'Simulation finished. No repository or GitHub changes were made.',
  };
  const done = current === 'ready' || phaseIndex < currentIndex;

  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 shrink-0">
        {done ? <CheckCircle2 aria-hidden="true" className="size-4 text-[var(--success-ink)]" /> : <CircleDot aria-hidden="true" className="size-4 text-[var(--accent)]" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-[var(--foreground)]">{details[phase]}</span>
        <span className="mt-0.5 block font-mono text-[11px] text-[var(--muted-foreground)]">{phase}</span>
      </span>
      <span className="shrink-0 pt-0.5 text-[11px] text-[var(--muted-foreground)]">{done ? 'done' : 'now'}</span>
    </li>
  );
}

export default function AutomatedRepairLab({ run }: { run: TestRun }) {
  const searchParams = useSearchParams();
  const buildParam = searchParams.get('build');
  const [execution, setExecution] = useState<TestRunExecution | null>(run.currentExecution ?? null);
  const [executionItems, setExecutionItems] = useState<TestRunItem[]>(run.currentExecution?.items ?? run.items ?? []);
  const [loadingExecution, setLoadingExecution] = useState(Boolean(buildParam));
  const [executionLoadError, setExecutionLoadError] = useState<string | null>(null);
  const cases = useMemo(() => buildRepairCases(executionItems), [executionItems]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [phase, setPhase] = useState<RepairPhase>('idle');
  const isRunning = phase !== 'idle' && phase !== 'ready';
  const isSample = cases.every((item) => item.source === 'sample');

  useEffect(() => {
    const index = Number(buildParam);
    if (!buildParam || !Number.isFinite(index) || index <= 0) {
      setExecution(run.currentExecution ?? null);
      setExecutionItems(run.currentExecution?.items ?? run.items ?? []);
      setExecutionLoadError(null);
      setLoadingExecution(false);
      return;
    }

    let cancelled = false;
    setLoadingExecution(true);
    setExecutionLoadError(null);

    testRunsApi.listExecutions(run.id, { index })
      .then((res) => {
        const target = res.data[0];
        if (!target) throw new Error(`Execution #${index} not found`);
        return testRunsApi.getExecution(run.id, target.id);
      })
      .then((res) => {
        if (cancelled) return;
        setExecution(res.data);
        setExecutionItems(res.data.items ?? []);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setExecutionLoadError(error instanceof Error ? error.message : `Failed to load execution #${index}`);
      })
      .finally(() => {
        if (!cancelled) setLoadingExecution(false);
      });

    return () => { cancelled = true; };
  }, [buildParam, run]);

  useEffect(() => {
    setSelectedIds(cases.map((item) => item.id));
  }, [cases]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setTimeout(() => {
      const currentIndex = PHASE_ORDER.indexOf(phase);
      setPhase(PHASE_ORDER[Math.min(currentIndex + 1, PHASE_ORDER.length - 1)]);
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [isRunning, phase]);

  const selectedCases = cases.filter((item) => selectedIds.includes(item.id));
  const phaseIndex = PHASE_ORDER.indexOf(phase);
  const progress = phase === 'ready' ? 100 : phase === 'idle' ? 0 : Math.round(((phaseIndex - 1) / PHASES.length) * 100);
  const baseCommit = execution?.commit?.slice(0, 8) ?? run.commit?.slice(0, 8);

  const toggleCase = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  };

  const startSimulation = () => {
    if (selectedCases.length === 0 || isRunning) return;
    setPhase('context');
  };

  if (loadingExecution) {
    return (
      <section className="flex flex-col gap-6" aria-label="Automated repair lab">
        <TestRunPageTabs projectId={run.projectId} runId={run.id} />
        <p className="text-sm text-[var(--muted-foreground)]">Loading execution #{buildParam}…</p>
      </section>
    );
  }

  if (executionLoadError) {
    return (
      <section className="flex flex-col gap-6" aria-label="Automated repair lab">
        <TestRunPageTabs projectId={run.projectId} runId={run.id} />
        <p className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-4 text-sm text-[var(--destructive)]">
          Could not load the selected execution: {executionLoadError}
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Automated repair lab" data-testid="automated-repair-lab">
      <TestRunPageTabs projectId={run.projectId} runId={run.id} />

      <div className="flex flex-col gap-4 border-b border-[var(--hairline)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link
            href={`/projects/${run.projectId}/test-runs/${run.id}`}
            className="mb-3 inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            Back to results
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">Repair lab</h1>
            <Badge className="border-[var(--chart-4)]/30 bg-[var(--chart-4)]/15 text-[var(--foreground)]">Preview</Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">
            Walk through how a Codex CLI repair would investigate failures from this run.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <GitBranch aria-hidden="true" className="size-3.5" />
          <span className="font-mono">{execution?.branch ?? run.branch ?? 'master'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{baseCommit ?? 'run commit'}</span>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-[var(--rounded-md)] border border-[var(--chart-4)]/30 bg-[var(--chart-4)]/10 p-4">
        <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--chart-4)]" />
        <p className="text-sm text-[var(--foreground)]">
          <span className="font-medium">Simulation only.</span> This walkthrough does not launch Codex, execute tests, change the run, or create a GitHub branch or PR.
          {isSample && <span className="text-[var(--muted-foreground)]"> This run has no failed cases in its loaded result set, so the screenshot examples are shown as sample data.</span>}
        </p>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.85fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--hairline)] p-4 sm:p-5">
              <div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">Failure input</h2>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                  {isSample ? 'Example failures from your screenshot' : `Failed cases from ${run.name}${execution?.executionIndex ? ` · Execution #${execution.executionIndex}` : ''}`}
                </p>
              </div>
              <Badge variant="outline">{selectedCases.length} selected</Badge>
            </div>
            <div className="flex flex-col gap-3 p-4 sm:p-5">
              {cases.map((item) => (
                <PreviewCaseRow
                  key={item.id}
                  item={item}
                  selected={selectedIds.includes(item.id)}
                  disabled={isRunning}
                  onToggle={() => toggleCase(item.id)}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] p-4 sm:px-5">
              <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
                <span className="flex size-6 items-center justify-center rounded-full bg-[var(--surface-300)]">
                  <Sparkles aria-hidden="true" className="size-3.5 text-[var(--accent)]" />
                </span>
                Codex CLI · account login
              </div>
              <Button
                type="button"
                variant="cta"
                disabled={selectedCases.length === 0 || isRunning || loadingExecution}
                onClick={startSimulation}
                data-testid="simulate-repair-button"
              >
                {isRunning ? <LoaderCircle aria-hidden="true" className="animate-spin" data-icon="inline-start" /> : phase === 'ready' ? <RotateCcw aria-hidden="true" data-icon="inline-start" /> : <Sparkles aria-hidden="true" data-icon="inline-start" />}
                {isRunning ? 'Simulating…' : phase === 'ready' ? 'Run simulation again' : 'Simulate repair'}
              </Button>
            </div>
          </section>

          <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
              <div>
                <h2 className="text-base font-semibold text-[var(--foreground)]">Agent activity</h2>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">The proposed job lifecycle, step by step.</p>
              </div>
              <Badge className={phase === 'ready' ? 'border-[var(--chart-2)]/30 bg-[var(--chart-2)]/15 text-[var(--success-ink)]' : isRunning ? 'border-[var(--chart-4)]/30 bg-[var(--chart-4)]/15 text-[var(--foreground)]' : ''}>
                {phase === 'ready' ? 'Preview complete' : isRunning ? 'In progress' : 'Ready'}
              </Badge>
            </div>
            <ol className="flex flex-col divide-y divide-[var(--hairline-soft)] px-4 sm:px-5" aria-live="polite">
              {PHASES.map((item) => (
                <li key={item.id} className="flex gap-3 py-3">
                  <span className="mt-0.5 shrink-0"><PhaseIcon phase={item.id} current={phase} /></span>
                  <span className="flex-1">
                    <span className="block text-sm font-medium text-[var(--foreground)]">{item.label}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted-foreground)]">{item.description}</span>
                  </span>
                </li>
              ))}
            </ol>
            {phase !== 'idle' && (
              <div className="border-t border-[var(--hairline)] p-4 sm:px-5">
                <div className="mb-2 flex items-center justify-between text-xs text-[var(--muted-foreground)]">
                  <span>Simulation progress</span>
                  <span>{progress}%</span>
                </div>
                <div
                  className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-300)]"
                  role="progressbar"
                  aria-label="Repair simulation progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <div className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-500" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-5">
          <section className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
            <div className="flex items-center gap-2 border-b border-[var(--hairline)] px-4 py-3">
              <Terminal aria-hidden="true" className="size-4 text-[var(--muted-foreground)]" />
              <h2 className="text-sm font-medium text-[var(--foreground)]">Run log</h2>
              <span className="ml-auto font-mono text-[11px] text-[var(--muted-foreground)]">demo</span>
            </div>
            <ol className="flex max-h-72 flex-col gap-3 overflow-y-auto p-4 font-mono text-[11px] leading-relaxed" aria-live="polite">
              {phase === 'idle' ? (
                <li className="text-[var(--muted-foreground)]">Start the simulation to see a sample worker log.</li>
              ) : (
                PHASE_ORDER.slice(1, phaseIndex + 1).map((activity) => (
                  <ActivityLine key={activity} phase={activity} current={phase} />
                ))
              )}
            </ol>
          </section>

          <section className="overflow-hidden rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
            <div className="flex items-center gap-2 border-b border-[var(--hairline)] px-4 py-3">
              <FileCode2 aria-hidden="true" className="size-4 text-[var(--muted-foreground)]" />
              <h2 className="text-sm font-medium text-[var(--foreground)]">Patch preview</h2>
              <Badge className="ml-auto">Illustrative</Badge>
            </div>
            {phase === 'ready' ? (
              <div className="border-b border-[var(--hairline)] bg-[var(--chart-2)]/10 px-4 py-2.5 text-xs text-[var(--success-ink)]">
                Simulated checks passed. No source files were changed.
              </div>
            ) : (
              <div className="border-b border-[var(--hairline)] px-4 py-2.5 text-xs text-[var(--muted-foreground)]">
                Example only · a real patch appears after the worker runs.
              </div>
            )}
            <div className="overflow-x-auto p-4">
              <div className="mb-2 truncate font-mono text-[11px] text-[var(--muted-foreground)]">src/pages/cs/report_page.py</div>
              <pre className="rounded-[var(--rounded-sm)] bg-[var(--surface-200)] p-3 font-mono text-[11px] leading-relaxed text-[var(--foreground)]"><code><span className="text-[var(--muted-foreground)]">  # Example selector update</span>{'\n'}<span className="text-[var(--destructive)]">- row = page.get_by_text(name)</span>{'\n'}<span className="text-[var(--success-ink)]">+ row = page.get_by_role("row", name=name)</span>{'\n'}<span className="text-[var(--success-ink)]">+ row.wait_for(state="visible")</span></code></pre>
            </div>
          </section>

          <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4">
            <div className="flex items-start gap-3">
              {phase === 'ready' ? <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--success-ink)]" /> : <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-medium text-[var(--foreground)]">Draft PR preview</h2>
                  <Badge variant="outline">Not created</Badge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {phase === 'ready' ? 'A real run would publish its validated patch for human review.' : 'A verified patch would be summarized here before opening a draft PR.'}
                </p>
                <div className="mt-3 flex items-center gap-2 rounded-[var(--rounded-sm)] bg-[var(--surface-200)] px-2.5 py-2 font-mono text-[11px] text-[var(--foreground)]">
                  <GitPullRequest aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                  codex/repair-tc-{selectedCases[0]?.ref.replace('TC-', '') ?? 'failure'}
                  <ArrowUpRight aria-hidden="true" className="ml-auto size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                </div>
              </div>
            </div>
          </section>
        </aside>
      </div>

      <details className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--surface-card)]">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-medium text-[var(--foreground)]">
          <Info aria-hidden="true" className="size-4 text-[var(--muted-foreground)]" />
          What a live repair will need
          <ArrowDown aria-hidden="true" className="ml-auto size-4 text-[var(--muted-foreground)]" />
        </summary>
        <div className="grid gap-4 border-t border-[var(--hairline)] p-4 text-xs text-[var(--muted-foreground)] sm:grid-cols-3">
          <p><strong className="text-[var(--foreground)]">Repository access</strong><br />Checkout the failed automation commit and search its tests, steps, and page objects.</p>
          <p><strong className="text-[var(--foreground)]">Reproducible test environment</strong><br />Reach Nexus and the configured QA environment with dedicated browser sessions.</p>
          <p><strong className="text-[var(--foreground)]">Reviewable result</strong><br />Keep the original run intact and attach real validation evidence to a draft PR.</p>
        </div>
      </details>

      <div className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] pt-4 text-xs text-[var(--muted-foreground)]">
        <span>Test run: {run.name} · #{run.id}{execution?.executionIndex ? ` · Execution #${execution.executionIndex}` : ''}</span>
        <Link href={`/projects/${run.projectId}/test-runs/${run.id}`} className="inline-flex items-center gap-1.5 hover:text-[var(--foreground)]">
          View results <ArrowUpRight aria-hidden="true" className="size-3.5" />
        </Link>
      </div>
    </section>
  );
}
