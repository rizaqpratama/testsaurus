'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, GitBranch, LoaderCircle, Sparkles } from 'lucide-react';
import type { TestRun, TestRunExecution, TestRunItem } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Field, FieldLabel, FieldDescription, FieldSet, FieldLegend, FieldGroup } from '@/components/ui/Field';
import { automationRepairsApi, type AutomationRepairJob, type AutomationRepairSettings } from '@/lib/api/automation-repairs';
import { testRunsApi } from '@/lib/api/test-runs';
import TestRunPageTabs from './TestRunPageTabs';
import { AutomatedRepairJobDetail } from './AutomatedRepairJobDetail';
import { AutomatedRepairJobList } from './AutomatedRepairJobList';
import type { RepairCase } from './AutomatedRepairLab.types';
import { cn } from '@/lib/cn';
import { RepairDisclosure } from './RepairDisclosure';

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
        error: (item.errorLog?.trim() || stepFailure?.message?.trim() || item.errorStack?.trim() || 'No error details were recorded for this case.').replace(/&#(?:10|x0*a);/gi, '\n'),
      };
    });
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
  const [jobSourceMode, setJobSourceMode] = useState<'execution_commit' | 'latest_branch' | undefined>();
  const [baseBranchOverride, setBaseBranchOverride] = useState('');
  const [queueing, setQueueing] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [settings, setSettings] = useState<AutomationRepairSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const useExecutionCommit = (jobSourceMode ?? settings?.sourceMode) === 'execution_commit';
  const executionId = execution?.id;
  const baseCommit = execution?.commit;
  const hasExactCommit = Boolean(baseCommit && /^[a-f\d]{40,64}$/i.test(baseCommit));
  const canResolveCommitFromRun = Boolean(execution?.githubRunId);
  const queueUnavailableReason = !executionId
    ? 'Select an execution before queueing a repair.'
    : !run.repairAgentEnabled ? 'Repair agent is off for this run. Enable it in the test run settings.'
    : settingsError ?? (!settings ? 'Loading repair settings…' : null)
      ?? (useExecutionCommit && !hasExactCommit && !canResolveCommitFromRun
      ? 'This execution has no exact Git commit SHA or linked GitHub Actions run to resolve one from.'
      : null);
  const cases = useMemo(() => buildFailedCases(executionItems), [executionItems]);
  const activeJobs = jobs.some((job) => job.status === 'running' || (run.repairAgentEnabled && (job.status === 'queued' || job.publicationStatus === 'pending' || job.publicationStatus === 'publishing')));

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
  }, [executionId]);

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
      const response = await automationRepairsApi.create(run.id, { executionId, itemIds: selectedIds, ...(jobSourceMode ? { sourceMode: jobSourceMode } : {}), ...(baseBranchOverride.trim() ? { baseBranch: baseBranchOverride.trim() } : {}) });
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

  const retryRepair = async () => {
    if (!selectedJob || retrying || !run.repairAgentEnabled || !['failed', 'needs_human', 'cancelled'].includes(selectedJob.status)) return;
    setRetrying(true); setError(null);
    try {
      const response = await automationRepairsApi.retry(run.id, selectedJob.id);
      setSelectedJob(response.data);
      await refreshJobs();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not retry the repair investigation');
    } finally { setRetrying(false); }
  };


  if (loadingExecution) {
    return <section className="flex flex-col gap-6" aria-label="Automation repair agent"><TestRunPageTabs projectId={run.projectId} runId={run.id} /><p className="text-sm text-[var(--muted-foreground)]">Loading execution #{buildParam}…</p></section>;
  }

  if (executionLoadError) {
    return <section className="flex flex-col gap-6" aria-label="Automation repair agent"><TestRunPageTabs projectId={run.projectId} runId={run.id} /><p className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-4 text-sm text-[var(--destructive)]">Could not load the selected execution: {executionLoadError}</p></section>;
  }

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6" aria-label="Automation repair agent" data-testid="automated-repair-lab">
      <TestRunPageTabs projectId={run.projectId} runId={run.id} />
      <header className="flex flex-col gap-3 border-b border-[var(--hairline)] pb-5">
        <Link href={`/projects/${run.projectId}/test-runs/${run.id}${buildParam ? `?build=${encodeURIComponent(buildParam)}` : ''}`} className="inline-flex w-fit items-center gap-1.5 text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">
          <ArrowLeft aria-hidden="true" className="size-3.5" /> Back to results
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">Repair agent</h1><p className="mt-1 text-sm text-[var(--muted-foreground)]">{run.name}{execution?.executionIndex ? ` · Execution #${execution.executionIndex}` : ''}</p></div>
          <div className="flex flex-wrap gap-2">{jobs.length > 0 && <Button variant="outline" asChild><a href="#classify-failures">New investigation</a></Button>}<Button variant="outline" asChild><Link href={`/projects/${run.projectId}/settings/repair-agent`}>Repair settings</Link></Button></div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--muted-foreground)]">
          <span className="inline-flex min-w-0 items-center gap-1.5"><GitBranch aria-hidden="true" className="size-3.5 shrink-0" /><span className="break-words font-mono">{execution?.githubRepoOwner && execution.githubRepoName ? `${execution.githubRepoOwner}/${execution.githubRepoName}` : 'Repository from execution workflow'}</span></span>
          <span>Failed revision: <span className="font-mono">{hasExactCommit ? baseCommit?.slice(0, 12) : canResolveCommitFromRun ? 'resolve from GitHub run' : 'not recorded'}</span></span>
          <span>{!settings ? 'Loading schedule…' : settings.queueMode === 'daily' ? `Daily at ${settings.dailyTime ?? 'configured time'} · ${settings.timeZone ?? 'project timezone'}` : 'Daily queueing off'}</span>
          {settings && <span>{settings.workerOnline ? 'Worker online' : 'Worker offline'}</span>}
          <Badge variant="outline">{run.repairAgentEnabled ? 'Enabled for this run' : 'Off for this run'}</Badge>
        </div>
      </header>
      {error && <p role="alert" className="rounded-[var(--rounded-md)] border border-[var(--destructive)]/30 bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{error}</p>}
      <div className="flex min-w-0 flex-col gap-4">
        <AutomatedRepairJobList jobs={jobs} loading={loadingJobs} selectedJobId={selectedJobId} onSelect={setSelectedJobId} onRefresh={() => void refreshJobs()} />
        <AutomatedRepairJobDetail key={selectedJob?.id} run={run} job={selectedJob} settings={settings} onChanged={(updated) => { setSelectedJobId(updated.id); setSelectedJob(updated); void refreshJobs(); }} publishing={publishing} retrying={retrying} onPublish={() => void publishRepair()} onRetry={() => void retryRepair()} />
      </div>
      <section className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]" aria-label="New investigation" id="classify-failures">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
          <div><h2 className="text-base font-semibold text-[var(--foreground)]">Classify failed cases</h2><p className="mt-1 text-sm text-[var(--muted-foreground)]">Select up to 20 cases. The agent reviews evidence first and proposes code changes only for an automation defect.</p></div>
          <Badge variant="outline">{selectedIds.length} of {cases.length} selected</Badge>
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          {cases.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">This execution has no failed cases to repair.</p> : cases.map((item) => {
            const selected = selectedIds.includes(item.id);
            return <div key={item.id} className={cn("min-w-0 rounded-[var(--rounded-md)] border p-3", selected ? "border-[var(--accent)]/40 bg-[var(--accent)]/5" : "border-[var(--hairline)]")} data-testid={`repair-case-${item.ref}`}>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={selected} onChange={() => toggleCase(item.id)} disabled={queueing || (!selected && selectedIds.length >= 20)} className="mt-1 size-4 shrink-0 accent-[var(--primary)] focus-visible:outline-[var(--ring)]" />
                <span className="min-w-0 flex-1"><span className="font-mono text-xs text-[var(--muted-foreground)]">{item.ref}</span><span className="mt-1 block break-words text-sm font-medium text-[var(--foreground)]">{item.title}</span></span>
              </label>
              <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-[var(--muted-foreground)]">{item.error.split('\n').find((line) => line.trim())}</p>
              <div className="mt-3"><RepairDisclosure title={`Failure details · ${item.ref}`}><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[var(--foreground)]">{item.error}</pre></RepairDisclosure></div>
            </div>;
          })}
          <RepairDisclosure title="Baseline options">
            <FieldSet disabled={queueing}>
              <FieldLegend>Repair baseline for this job</FieldLegend>
              <FieldGroup>
                <Field orientation="horizontal"><input id="repair-execution-baseline" type="checkbox" checked={useExecutionCommit} onChange={(e) => setJobSourceMode(e.target.checked ? 'execution_commit' : 'latest_branch')} className="size-4 accent-[var(--primary)]" /><FieldLabel htmlFor="repair-execution-baseline">Use the exact failing execution commit</FieldLabel></Field>
                <Field><FieldLabel htmlFor="repair-job-base">PR base branch override</FieldLabel><Input id="repair-job-base" value={baseBranchOverride} onChange={(e) => setBaseBranchOverride(e.target.value)} placeholder="Use project or workflow branch" maxLength={255} /><FieldDescription>For a historical commit, choose a separate branch pointing at that commit. The PR target must match the inspected baseline.</FieldDescription></Field>
              </FieldGroup>
            </FieldSet>
          </RepairDisclosure>
        </div>
        <div className="flex flex-col gap-3 border-t border-[var(--hairline)] p-4 sm:p-5">
          <p className="break-words text-xs text-[var(--muted-foreground)]">Baseline: <span className="font-mono text-[var(--foreground)]">{useExecutionCommit ? hasExactCommit ? baseCommit?.slice(0, 12) : 'Exact execution commit' : baseBranchOverride.trim() || settings?.baseBranch || execution?.branch || run.branch || 'Workflow branch'}</span> · {useExecutionCommit ? 'Failing execution source' : 'Latest branch source'}</p>
          {queueUnavailableReason && <p role="status" className="text-sm text-[var(--muted-foreground)]">{queueUnavailableReason}{!run.repairAgentEnabled && <> <Link href={`/projects/${run.projectId}/test-runs/${run.id}/settings`} className="underline underline-offset-2">Edit test run</Link></>}</p>}
          {!queueUnavailableReason && !useExecutionCommit && <p className="text-xs text-[var(--muted-foreground)]">The worker will fetch {baseBranchOverride.trim() || settings?.baseBranch || execution?.branch || run.branch || 'the workflow branch'} and record its SHA automatically.</p>}
          {!queueUnavailableReason && useExecutionCommit && !hasExactCommit && canResolveCommitFromRun && <p role="status" className="text-xs text-[var(--muted-foreground)]">Testsaurus will resolve the exact commit from this execution’s GitHub Actions run before queueing.</p>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[var(--muted-foreground)]">Codex CLI · Background investigation · No test rerun</span>
            <Button type="button" variant="cta" disabled={Boolean(queueUnavailableReason) || !selectedIds.length || queueing || loadingJobs} onClick={queueRepair} data-testid="queue-repair-button">
              {queueing ? <LoaderCircle aria-hidden="true" className="animate-spin motion-reduce:animate-none" data-icon="inline-start" /> : <Sparkles aria-hidden="true" data-icon="inline-start" />}{queueing ? 'Queuing…' : 'Classify failures'}
            </Button>
          </div>
        </div>
      </section>
    </section>
  );
}
