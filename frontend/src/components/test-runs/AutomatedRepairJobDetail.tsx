'use client';

import { permitsAutomationRepair } from '@testsaurus/shared';
import { AutomatedRepairTriage } from './AutomatedRepairTriage';
import { Code2 } from 'lucide-react';
import Link from 'next/link';
import type { TestRun } from '@/types';
import { Badge } from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import type { AutomationRepairJob, AutomationRepairSettings } from '@/lib/api/automation-repairs';
import { repairStatusClass, repairStatusLabel } from './AutomatedRepairJobList';

export function AutomatedRepairJobDetail({
  run,
  job,
  settings,
  publishing,
  retrying,
  onPublish,
  onRetry,
}: {
  run: TestRun;
  job: AutomationRepairJob | null;
  settings: AutomationRepairSettings | null;
  publishing: boolean;
  retrying: boolean;
  onPublish: () => void;
  onRetry: () => void;
}) {
  if (!job) return null;
  return (
    <section className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
        <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair #{job.id}</h2><p className="mt-1 font-mono text-xs text-[var(--muted-foreground)]">{job.repositoryOwner}/{job.repositoryName} · {job.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</p></div>
        <Badge className={repairStatusClass(job.status)}>{repairStatusLabel(job)}</Badge>
      </div>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        {job.triage && <AutomatedRepairTriage triage={job.triage} />}
        <p className="text-sm text-[var(--foreground)]">{job.diagnosis ?? job.statusMessage ?? 'Waiting for the VPS repair worker.'}</p>
        {job.status === 'queued' && <p className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 text-xs text-[var(--muted-foreground)]">The job stays queued until the separate Docker worker is running, has a Codex account session, and can read the target repository.</p>}
        {job.result && <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Validation</h3><p className="text-xs text-[var(--muted-foreground)]">No scenario rerun or QA validation was performed.</p></div>}
        {job.result?.changedPaths?.length ? <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Changed files</h3><ul className="list-inside list-disc text-xs text-[var(--muted-foreground)]">{job.result.changedPaths.map((path) => <li key={path} className="font-mono">{path}</li>)}</ul></div> : null}
        {job.result?.proposedClassification && <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Classification</h3><p className="text-xs text-[var(--muted-foreground)]">{formatClassification(job.result.proposedClassification)}</p></div>}
        {job.attempts?.length ? <section className="rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3" aria-label="Repair attempt history">
          <div className="mb-3 flex items-start justify-between gap-3"><div><h3 className="text-xs font-semibold text-[var(--foreground)]">Investigation attempts</h3><p className="mt-1 text-xs text-[var(--muted-foreground)]">Persisted worker runs and runtime metadata. Results remain unvalidated.</p></div><Badge variant="outline">{job.attempts.length}</Badge></div>
          <ol className="flex flex-col gap-3">
            {job.attempts.map((attempt) => <li key={attempt.id ?? `${attempt.jobId}-${attempt.attemptNumber}`} className="rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-[var(--foreground)]">Attempt #{attempt.attemptNumber}</span><Badge className={repairStatusClass(attempt.status)}>{formatAttemptStatus(attempt.status, attempt.phase)}</Badge></div>
              <dl className="mt-2 grid gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)] sm:grid-cols-2">
                <div><dt className="inline">Worker: </dt><dd className="inline font-mono">{attempt.workerId ?? 'unknown'}</dd></div>
                <div><dt className="inline">Source: </dt><dd className="inline font-mono">{attempt.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</dd></div>
                <div><dt className="inline">Started: </dt><dd className="inline">{formatDate(attempt.startedAt)}</dd></div>
                <div><dt className="inline">Finished: </dt><dd className="inline">{attempt.finishedAt ? formatDate(attempt.finishedAt) : 'in progress'}</dd></div>
                {attempt.sessionId && <div><dt className="inline">Session: </dt><dd className="inline font-mono">{attempt.sessionId}</dd></div>}
              </dl>
              {attempt.runtimeMetadata && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">{Object.entries(attempt.runtimeMetadata).filter(([, value]) => value).map(([key, value]) => <span key={key}><span className="font-medium">{formatMetadataKey(key)}:</span> {value}</span>)}</div>}
              {attempt.result?.proposedClassification && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Classification: {formatClassification(attempt.result.proposedClassification)}</p>}
              {attempt.diagnosis && <p className="mt-2 text-xs text-[var(--muted-foreground)]">{attempt.diagnosis}</p>}
            </li>)}
          </ol>
        </section> : null}
        {job.status !== 'triaged' && canRetryRepair(run, job) && <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
          <div><h3 className="text-xs font-semibold text-[var(--foreground)]">Try investigation again</h3><p className="mt-1 text-xs text-[var(--muted-foreground)]">Start a new worker attempt for this job. Any patch remains unvalidated.</p></div>
          <Button type="button" variant="outline" disabled={retrying} onClick={onRetry}>{retrying ? 'Retrying…' : 'Retry investigation'}</Button>
        </div>}
        {job.status === 'patch_ready' && <div className="flex flex-col gap-2 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">Draft PR publishing</h3>
          {job.pullRequestUrl ? <a href={job.pullRequestUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--foreground)] underline underline-offset-2">Open draft PR</a> : <>
            {['pending', 'publishing'].includes(job.publicationStatus ?? '') ? <p role="status" className="text-xs text-[var(--muted-foreground)]">{run.repairAgentEnabled ? 'Publishing draft PR in the background…' : 'Draft PR publication is paused while the repair agent is off for this run.'}</p> : <Button type="button" variant="outline" disabled={publishing || !run.repairAgentEnabled || !settings?.publisherTokenConfigured || !permitsAutomationRepair(job.triage)} onClick={onPublish}>{publishing ? 'Queuing…' : job.publicationStatus === 'failed' ? 'Retry draft PR' : 'Create draft PR'}</Button>}
            {!permitsAutomationRepair(job.triage) && <p className="text-xs text-[var(--muted-foreground)]">Publishing requires a triage decision that authorizes an automation repair. Older patches remain available for review.</p>}
            {!settings?.publisherTokenConfigured && <p className="text-xs text-[var(--muted-foreground)]">Save a GitHub publishing credential in <Link href={`/projects/${run.projectId}/settings/repair-agent`} className="underline">repair agent settings</Link>.</p>}
          </>}
          {job.publicationError && <p role="alert" className="text-xs text-[var(--destructive)]">{job.publicationError}</p>}
        </div>}
        {job.patchDiff && <div><h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]"><Code2 aria-hidden="true" className="size-3.5" />Proposed diff · unvalidated</h3><pre className="max-h-[480px] overflow-auto whitespace-pre rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3 font-mono text-[11px] leading-relaxed text-[var(--foreground)]">{job.patchDiff}</pre></div>}
        {job.events?.length ? <div><h3 className="mb-2 text-xs font-semibold text-[var(--foreground)]">Activity</h3><ol className="flex flex-col gap-2">{job.events.map((event) => <li key={event.id} className="flex items-start gap-2 text-xs"><span className="mt-1 size-1.5 shrink-0 rounded-full bg-[var(--accent)]" /><span className="min-w-0 flex-1 text-[var(--muted-foreground)]">{event.message}</span><time className="shrink-0 text-[var(--muted-foreground)]">{new Date(event.createdAt).toLocaleTimeString()}</time></li>)}</ol></div> : null}
      </div>
    </section>
  );
}

function canRetryRepair(run: TestRun, job: AutomationRepairJob): boolean {
  return run.repairAgentEnabled === true && ['failed', 'needs_human', 'cancelled'].includes(job.status);
}

function formatDate(value: string | Date | null): string {
  if (!value) return 'not recorded';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? String(value) : date.toLocaleString();
}

function formatClassification(value: string): string {
  return value.replaceAll('_', ' ');
}

function formatAttemptStatus(status: AutomationRepairJob['status'], phase: AutomationRepairJob['phase']): string {
  if (status === 'running') return phase.replaceAll('_', ' ');
  return status.replaceAll('_', ' ');
}

function formatMetadataKey(value: string): string {
  return value.replace(/([A-Z])/g, ' $1').replace(/^./, (character) => character.toUpperCase());
}
