'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, Check, CircleDot, Clock3, Code2, GitBranch, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react';
import type { TestRun, TestRunExecution, TestRunItem } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { automationRepairsApi, type AutomationRepairJob, type AutomationRepairSettings } from '@/lib/api/automation-repairs';
import { testRunsApi } from '@/lib/api/test-runs';
import TestRunPageTabs from './TestRunPageTabs';

type RepairCase = {
  id: number;
  ref: string;
  title: string;
  error: string;
};

type LocalSimulationStage = 'idle' | 'queued' | 'preparing' | 'investigating' | 'complete';

const LOCAL_SIMULATION_STAGES: Exclude<LocalSimulationStage, 'idle'>[] = [
  'queued',
  'preparing',
  'investigating',
  'complete',
];

const LOCAL_SIMULATION_LABELS: Record<Exclude<LocalSimulationStage, 'idle'>, string> = {
  queued: 'Selected failures captured in this browser',
  preparing: 'Repository checkout skipped in local demo',
  investigating: 'Codex CLI skipped in local demo',
  complete: 'Demo finished; no repair job or code change was created',
};

function buildFailedCases(items: TestRunItem[]): RepairCase[] {
  return items
    .filter((item) => item.executionStatus === 'failed' || item.executionStatus === 'error')
    .map((item) => {
      const ref = item.testCase?.refId ?? item.tcRefId ?? `CASE-${item.testCaseId}`;
      const stepFailure = item.stepStatuses?.find((step) => step.status === 'failed' || step.status === 'error');
      return {
        id: item.id,
        ref,
        title: item.snapshotTitle ?? item.testCase?.title ?? 'Failed scenario',
        error: item.errorLog?.trim() || stepFailure?.message?.trim() || item.errorStack?.trim() || 'No error details were recorded for this case.',
      };
    });
}

function statusLabel(job: AutomationRepairJob): string {
  if (job.status === 'queued') return 'Waiting for worker';
  if (job.status === 'running') return job.statusMessage || job.phase.replaceAll('_', ' ');
  if (job.status === 'patch_ready') return 'Patch ready · unvalidated';
  if (job.status === 'needs_human') return 'Needs human review';
  if (job.status === 'cancelled') return 'Cancelled';
  return 'Failed';
}

function statusClass(status: AutomationRepairJob['status']): string {
  if (status === 'patch_ready') return 'border-[var(--chart-2)]/30 bg-[var(--chart-2)]/10 text-[var(--success-ink)]';
  if (status === 'running') return 'border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--foreground)]';
  if (status === 'failed' || status === 'needs_human') return 'border-[var(--destructive)]/30 bg-[var(--destructive)]/10 text-[var(--destructive)]';
  return 'border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--muted-foreground)]';
}

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleString();
}

export default function AutomatedRepairLab({ run }: { run: TestRun }) {
  const searchParams = useSearchParams();
  const buildParam = searchParams.get('build');
  const [execution, setExecution] = useState<TestRunExecution | null>(run.currentExecution ?? null);
  const [executionItems, setExecutionItems] = useState<TestRunItem[]>(run.currentExecution?.items ?? run.items ?? []);
  const [loadingExecution, setLoadingExecution] = useState(Boolean(buildParam));
  const [executionLoadError, setExecutionLoadError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [jobs, setJobs] = useState<AutomationRepairJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(null);
  const [selectedJob, setSelectedJob] = useState<AutomationRepairJob | null>(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [queueing, setQueueing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [settings, setSettings] = useState<AutomationRepairSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [localSimulationStage, setLocalSimulationStage] = useState<LocalSimulationStage>('idle');
  const [localSimulationCaseRefs, setLocalSimulationCaseRefs] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const executionId = execution?.id;
  const baseCommit = execution?.commit;
  const hasExactCommit = Boolean(baseCommit && /^[a-f\d]{40,64}$/i.test(baseCommit));
  const canResolveCommitFromRun = Boolean(execution?.githubRunId);
  const queueUnavailableReason = !executionId
    ? 'Select an execution before queueing a repair.'
    : !run.repairAgentEnabled ? 'Repair agent is off for this run. Enable it in the test run settings.'
    : settingsError ?? (!settings ? 'Loading repair settings…' : null)
      ?? (settings?.sourceMode === 'execution_commit' && !hasExactCommit && !canResolveCommitFromRun
      ? 'This execution has no exact Git commit SHA or linked GitHub Actions run to resolve one from.'
      : null);
  const cases = useMemo(() => buildFailedCases(executionItems), [executionItems]);
  const activeJobs = jobs.some((job) => job.status === 'running' || (run.repairAgentEnabled && (job.status === 'queued' || job.publicationStatus === 'pending' || job.publicationStatus === 'publishing')));
  const localSimulationInProgress = ['queued', 'preparing', 'investigating'].includes(localSimulationStage);
  const showLocalSimulation = process.env.NODE_ENV !== 'production';

  useEffect(() => {
    let cancelled = false;
    setSettings(null); setSettingsError(null);
    automationRepairsApi.settings(run.projectId).then((response) => {
      if (!cancelled) setSettings(response.data);
    }).catch((failure) => {
      if (!cancelled) setSettingsError(failure instanceof Error ? failure.message : 'Could not load repair settings');
    });
    return () => { cancelled = true; };
  }, [run.projectId]);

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
      .catch((loadError: unknown) => {
        if (!cancelled) setExecutionLoadError(loadError instanceof Error ? loadError.message : `Failed to load execution #${index}`);
      })
      .finally(() => { if (!cancelled) setLoadingExecution(false); });

    return () => { cancelled = true; };
  }, [buildParam, run]);

  useEffect(() => setSelectedIds(cases.slice(0, 20).map((item) => item.id)), [cases]);

  useEffect(() => {
    setSelectedJobId(null);
    setSelectedJob(null);
    setLocalSimulationStage('idle');
    setLocalSimulationCaseRefs([]);
  }, [executionId]);

  useEffect(() => {
    const nextStage: Partial<Record<LocalSimulationStage, LocalSimulationStage>> = {
      queued: 'preparing',
      preparing: 'investigating',
      investigating: 'complete',
    };
    const next = nextStage[localSimulationStage];
    if (!next) return;
    const timer = window.setTimeout(() => setLocalSimulationStage(next), 650);
    return () => window.clearTimeout(timer);
  }, [localSimulationStage]);

  const refreshJobs = useCallback(async () => {
    if (!executionId) {
      setJobs([]);
      setSelectedJob(null);
      setLoadingJobs(false);
      return;
    }
    const list = await automationRepairsApi.list(run.id, executionId);
    setJobs(list.data);
    const targetJobId = list.data.some((job) => job.id === selectedJobId)
      ? selectedJobId
      : list.data[0]?.id ?? null;
    if (targetJobId !== null) {
      const detail = await automationRepairsApi.get(run.id, targetJobId);
      setSelectedJob(detail.data);
      setSelectedJobId(targetJobId);
    } else {
      setSelectedJobId(null);
      setSelectedJob(null);
    }
    setError(null);
  }, [executionId, run.id, selectedJobId]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        await refreshJobs();
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Could not load repair jobs');
      } finally {
        if (!cancelled) setLoadingJobs(false);
      }
    };
    setLoadingJobs(true);
    void load();
    const timer = window.setInterval(() => { if (activeJobs) void load(); }, 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeJobs, refreshJobs]);

  const toggleCase = (id: number) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  };

  const queueRepair = async () => {
    if (!executionId || selectedIds.length === 0 || queueing || queueUnavailableReason) return;
    setQueueing(true);
    setError(null);
    try {
      const response = await automationRepairsApi.create(run.id, { executionId, itemIds: selectedIds });
      setSelectedJobId(response.data.id);
      setSelectedJob(response.data);
      await refreshJobs();
    } catch (queueError) {
      setError(queueError instanceof Error ? queueError.message : 'Could not queue the repair job');
    } finally {
      setQueueing(false);
    }
  };

  const publishRepair = async () => {
    if (!selectedJob || publishing) return;
    setPublishing(true); setError(null);
    try {
      await automationRepairsApi.publish(run.id, selectedJob.id);
      await refreshJobs();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not queue draft PR publication');
    } finally { setPublishing(false); }
  };

  const runLocalSimulation = () => {
    if (selectedIds.length === 0 || localSimulationInProgress) return;
    setLocalSimulationCaseRefs(cases.filter((item) => selectedIds.includes(item.id)).map((item) => item.ref));
    setLocalSimulationStage('queued');
  };

  if (loadingExecution) {
    return <section className="flex flex-col gap-6" aria-label="Automation repair agent"><TestRunPageTabs projectId={run.projectId} runId={run.id} /><p className="text-sm text-[var(--muted-foreground)]">Loading execution #{buildParam}…</p></section>;
  }

  if (executionLoadError) {
    return <section className="flex flex-col gap-6" aria-label="Automation repair agent"><TestRunPageTabs projectId={run.projectId} runId={run.id} /><p className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-4 text-sm text-[var(--destructive)]">Could not load the selected execution: {executionLoadError}</p></section>;
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Automation repair agent" data-testid="automated-repair-lab">
      <TestRunPageTabs projectId={run.projectId} runId={run.id} />

      <header className="flex flex-col gap-4 border-b border-[var(--hairline)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href={`/projects/${run.projectId}/test-runs/${run.id}`} className="mb-3 inline-flex items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
            <ArrowLeft aria-hidden="true" className="size-3.5" /> Back to results
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">Automation repair agent</h1>
            <Badge variant="outline">Live job flow</Badge>
          </div>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted-foreground)]">Queue failed automation cases for Codex CLI on the separate VPS worker.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <GitBranch aria-hidden="true" className="size-3.5" />
          <span className="font-mono">{execution?.githubRepoOwner && execution.githubRepoName ? `${execution.githubRepoOwner}/${execution.githubRepoName} · ` : ''}{settings?.baseBranch || execution?.branch || run.branch || 'branch not recorded'}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">{hasExactCommit ? baseCommit?.slice(0, 12) : canResolveCommitFromRun ? 'resolve from GitHub run' : 'commit not recorded'}</span>
        </div>
      </header>

      <div className="flex items-start gap-3 rounded-[var(--rounded-md)] border border-[var(--chart-4)]/30 bg-[var(--chart-4)]/10 p-4">
        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--chart-4)]" />
        <p className="text-sm text-[var(--foreground)]">
          Jobs use the revision selected in project settings. The worker proposes automation patches; QA scenarios are not run, so patches and draft PRs are marked unvalidated.
        </p>
      </div>
      <p className="-mt-4 text-xs text-[var(--muted-foreground)]">Repairs use the repository from this execution’s workflow and accept up to 20 failed cases per job. <Link href={`/projects/${run.projectId}/settings/repair-agent`} className="underline underline-offset-2">Configure repair agent</Link></p>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
        <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--hairline)] p-4 sm:p-5">
            <div>
              <h2 className="text-base font-semibold text-[var(--foreground)]">Failed cases</h2>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">{run.name}{execution?.executionIndex ? ` · Execution #${execution.executionIndex}` : ''}</p>
            </div>
            <Badge variant="outline">{selectedIds.length} selected</Badge>
          </div>

          <div className="flex flex-col gap-3 p-4 sm:p-5">
            {cases.length === 0 ? (
              <p className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-4 text-sm text-[var(--muted-foreground)]">This execution has no failed cases to repair.</p>
            ) : cases.map((item) => {
              const selected = selectedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleCase(item.id)}
                  disabled={queueing || (!selected && selectedIds.length >= 20)}
                  aria-pressed={selected}
                  className={`w-full rounded-[var(--rounded-md)] border p-3 text-left transition-colors disabled:cursor-default ${selected ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5' : 'border-[var(--hairline)] bg-[var(--surface-card)] hover:bg-[var(--canvas-soft)]'}`}
                  data-testid={`repair-case-${item.ref}`}
                >
                  <span className="flex items-start gap-3">
                    <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-primary)]' : 'border-[var(--hairline-strong)] text-transparent'}`}>{selected && <Check aria-hidden="true" className="size-3" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-[var(--muted-foreground)]">{item.ref}</span><Badge variant="outline">Failed</Badge></span>
                      <span className="mt-1 block text-sm font-medium text-[var(--foreground)]">{item.title}</span>
                      <span className="mt-1 block whitespace-pre-wrap break-words text-xs leading-relaxed text-[var(--muted-foreground)]">{item.error}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] p-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]"><span className="flex size-6 items-center justify-center rounded-full bg-[var(--surface-300)]"><Sparkles aria-hidden="true" className="size-3.5 text-[var(--accent)]" /></span>Codex CLI · account login</div>
              {queueUnavailableReason && <p role="status" className="mt-2 text-xs text-[var(--chart-4)]">{queueUnavailableReason}{!run.repairAgentEnabled && <> <Link href={`/projects/${run.projectId}/test-runs/${run.id}/settings`} className="underline underline-offset-2">Edit test run</Link></>}</p>}
              {!queueUnavailableReason && settings?.sourceMode === 'latest_branch' && <p className="mt-2 text-xs text-[var(--muted-foreground)]">The worker will fetch {settings.baseBranch || execution?.branch || run.branch || 'the workflow branch'} and record its SHA automatically.</p>}
              {!queueUnavailableReason && settings?.sourceMode === 'execution_commit' && !hasExactCommit && canResolveCommitFromRun && <p role="status" className="mt-2 text-xs text-[var(--muted-foreground)]">Testsaurus will resolve the exact commit from this execution’s GitHub Actions run before queueing.</p>}
              {error && <p role="alert" className="mt-2 rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-2 text-xs text-[var(--destructive)]">{error}</p>}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              {showLocalSimulation && <Button type="button" variant="outline" disabled={!selectedIds.length || localSimulationInProgress} onClick={runLocalSimulation} data-testid="simulate-repair-button">
                {localSimulationInProgress ? <LoaderCircle aria-hidden="true" className="animate-spin" data-icon="inline-start" /> : <RefreshCw aria-hidden="true" data-icon="inline-start" />}
                {localSimulationStage === 'complete' ? 'Run simulation again' : localSimulationInProgress ? 'Simulating…' : 'Run local simulation'}
              </Button>}
              <Button type="button" variant="cta" disabled={Boolean(queueUnavailableReason) || !selectedIds.length || queueing || loadingJobs} onClick={queueRepair} data-testid="queue-repair-button">
                {queueing ? <LoaderCircle aria-hidden="true" className="animate-spin" data-icon="inline-start" /> : <Sparkles aria-hidden="true" data-icon="inline-start" />}
                {queueing ? 'Queuing…' : 'Queue repair'}
              </Button>
            </div>
          </div>
        </section>

        <div className="flex min-w-0 flex-col gap-5">
          {localSimulationStage !== 'idle' && (
            <section className="rounded-[var(--rounded-lg)] border border-[var(--chart-4)]/30 bg-[var(--surface-card)]" aria-label="Local repair simulation" data-testid="local-repair-simulation">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
                <div><h2 className="text-base font-semibold text-[var(--foreground)]">Local simulation</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">{localSimulationCaseRefs.length} selected failure{localSimulationCaseRefs.length === 1 ? '' : 's'} · {localSimulationCaseRefs.join(', ')}</p></div>
                <Badge variant="outline">Demo only</Badge>
              </div>
              <div className="p-4 sm:p-5">
                <p className="mb-3 text-xs text-[var(--muted-foreground)]">This previews the job stages in your browser. It does not call GitHub, Codex CLI, or the repair API, and it creates no patch.</p>
                <p role="status" data-testid="local-simulation-status" className="mb-3 text-xs text-[var(--foreground)]">
                  {localSimulationStage === 'complete' ? 'Local simulation complete. No repair job was created.' : `Local simulation ${localSimulationStage}…`}
                </p>
                <ol className="flex flex-col gap-2" aria-live="polite">
                  {LOCAL_SIMULATION_STAGES.map((stage) => {
                    const stageIndex = LOCAL_SIMULATION_STAGES.indexOf(stage);
                    const activeIndex = LOCAL_SIMULATION_STAGES.indexOf(localSimulationStage as Exclude<LocalSimulationStage, 'idle'>);
                    const done = stageIndex < activeIndex || localSimulationStage === 'complete';
                    const current = stage === localSimulationStage;
                    return <li key={stage} className="flex items-center gap-2 text-xs">
                      {done ? <Check aria-hidden="true" className="size-3.5 text-[var(--success-ink)]" /> : current ? <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin text-[var(--accent)]" /> : <CircleDot aria-hidden="true" className="size-3.5 text-[var(--muted-foreground)]" />}
                      <span className={current || done ? 'text-[var(--foreground)]' : 'text-[var(--muted-foreground)]'}>{LOCAL_SIMULATION_LABELS[stage]}</span>
                    </li>;
                  })}
                </ol>
              </div>
            </section>
          )}
          <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
              <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair jobs</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">Persisted in Testsaurus; progress refreshes automatically.</p></div>
              <button type="button" className="rounded-[var(--rounded-sm)] p-2 text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] hover:text-[var(--foreground)]" onClick={() => void refreshJobs()} aria-label="Refresh repair jobs"><RefreshCw aria-hidden="true" className="size-4" /></button>
            </div>
            <div className="flex flex-col gap-2 p-4 sm:p-5">
              {loadingJobs ? <p className="text-sm text-[var(--muted-foreground)]">Loading repair jobs…</p> : jobs.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">No repair jobs have been created for this execution.</p> : jobs.map((job) => (
                <button key={job.id} type="button" onClick={() => setSelectedJobId(job.id)} className={`flex w-full items-start gap-3 rounded-[var(--rounded-md)] border p-3 text-left ${selectedJobId === job.id ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5' : 'border-[var(--hairline)] hover:bg-[var(--canvas-soft)]'}`}>
                  {job.status === 'running' ? <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-[var(--accent)]" /> : job.status === 'queued' ? <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" /> : <CircleDot aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" />}
                  <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium text-[var(--foreground)]">Repair #{job.id}</span><Badge className={statusClass(job.status)}>{statusLabel(job)}</Badge></span><span className="mt-1 block text-xs text-[var(--muted-foreground)]">{dateLabel(job.createdAt)} · attempt {job.attemptCount || 0}</span></span>
                </button>
              ))}
            </div>
          </section>

          {selectedJob && (
            <section className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
                <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair #{selectedJob.id}</h2><p className="mt-1 font-mono text-xs text-[var(--muted-foreground)]">{selectedJob.repositoryOwner}/{selectedJob.repositoryName} · {selectedJob.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</p></div>
                <Badge className={statusClass(selectedJob.status)}>{statusLabel(selectedJob)}</Badge>
              </div>
              <div className="flex flex-col gap-4 p-4 sm:p-5">
                <p className="text-sm text-[var(--foreground)]">{selectedJob.diagnosis ?? selectedJob.statusMessage ?? 'Waiting for the VPS repair worker.'}</p>
                {selectedJob.status === 'queued' && <p className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 text-xs text-[var(--muted-foreground)]">The job stays queued until the separate Docker worker is running, has a Codex account session, and can read the target repository.</p>}
                {selectedJob.result && <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Validation</h3><p className="text-xs text-[var(--muted-foreground)]">Not run. A QA environment and exact scenario selector have not been provisioned.</p></div>}
                {selectedJob.result?.changedPaths?.length ? <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Changed files</h3><ul className="list-inside list-disc text-xs text-[var(--muted-foreground)]">{selectedJob.result.changedPaths.map((path) => <li key={path} className="font-mono">{path}</li>)}</ul></div> : null}
                {selectedJob.status === 'patch_ready' && <div className="flex flex-col gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
                  <h3 className="text-xs font-semibold text-[var(--foreground)]">Draft PR publishing</h3>
                  {selectedJob.pullRequestUrl ? <a href={selectedJob.pullRequestUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--foreground)] underline underline-offset-2">Open draft PR</a> : <>
                    {['pending', 'publishing'].includes(selectedJob.publicationStatus ?? '') ? <p role="status" className="text-xs text-[var(--muted-foreground)]">{run.repairAgentEnabled ? 'Publishing draft PR in the background…' : 'Draft PR publication is paused while the repair agent is off for this run.'}</p> : <Button type="button" variant="outline" disabled={publishing || !run.repairAgentEnabled || !settings?.publisherTokenConfigured} onClick={publishRepair}>{publishing ? 'Queuing…' : selectedJob.publicationStatus === 'failed' ? 'Retry draft PR' : 'Create draft PR'}</Button>}
                    {!settings?.publisherTokenConfigured && <p className="text-xs text-[var(--muted-foreground)]">Save a GitHub publishing credential in <Link href={`/projects/${run.projectId}/settings/repair-agent`} className="underline">repair agent settings</Link>.</p>}
                  </>}
                  {selectedJob.publicationError && <p role="alert" className="text-xs text-[var(--destructive)]">{selectedJob.publicationError}</p>}
                </div>}
                {selectedJob.patchDiff && <div><h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]"><Code2 aria-hidden="true" className="size-3.5" />Proposed diff · unvalidated</h3><pre className="max-h-[480px] overflow-auto whitespace-pre rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">{selectedJob.patchDiff}</pre></div>}
                {selectedJob.events?.length ? <div><h3 className="mb-2 text-xs font-semibold text-[var(--foreground)]">Activity</h3><ol className="flex flex-col gap-2">{selectedJob.events.map((event) => <li key={event.id} className="flex items-start gap-2 text-xs"><span className="mt-1 size-1.5 shrink-0 rounded-full bg-[var(--accent)]" /><span className="min-w-0 flex-1 text-[var(--muted-foreground)]">{event.message}</span><time className="shrink-0 text-[var(--muted-foreground)]">{new Date(event.createdAt).toLocaleTimeString()}</time></li>)}</ol></div> : null}
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
