'use client';

import { RepairQaReview } from './RepairQaReview';
import { RepairCaseDecisions } from './RepairCaseDecisions';

import { permitsAutomationRepair } from '@testsaurus/shared';
import { AutomatedRepairUsage } from './AutomatedRepairUsage';
import { AutomatedRepairTriage } from './AutomatedRepairTriage';
import { ExternalLink } from 'lucide-react';
import { RepairDisclosure } from './RepairDisclosure';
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
  onChanged,
}: {
  run: TestRun;
  job: AutomationRepairJob | null;
  settings: AutomationRepairSettings | null;
  publishing: boolean;
  retrying: boolean;
  onPublish: () => void;
  onRetry: () => void;
  onChanged?: (job: AutomationRepairJob) => void;
}) {
  if (!job) return null;
  const outcome = jobOutcome(job);
  return (
    <section className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
        <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair #{job.id}</h2><p className="mt-1 break-words font-mono text-xs text-[var(--muted-foreground)]">{job.repositoryOwner}/{job.repositoryName} · {job.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</p></div>
        <Badge className={repairStatusClass(job.status)}>{repairStatusLabel(job)}</Badge>
      </div>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <section aria-label="Job outcome" aria-live="polite" className="rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] p-4">
          <h3 className="text-lg font-semibold text-[var(--foreground)]">{outcome.title}</h3>
          <p className="mt-1 break-words text-sm leading-relaxed text-[var(--muted-foreground)]">{outcome.description}</p>
        </section>
        {job.status === 'patch_ready' && <div className="flex flex-col items-start gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
          <h3 className="text-xs font-semibold text-[var(--foreground)]">Review the proposed fix</h3>
          {job.pullRequestUrl && job.publicationStatus === 'published' ? <Button variant="cta" asChild><a href={job.pullRequestUrl} target="_blank" rel="noopener noreferrer">Open draft PR<ExternalLink aria-hidden="true" data-icon="inline-end" /></a></Button> : <>
            {job.pullRequestUrl && <a href={job.pullRequestUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">Existing PR · contains the previous proposal</a>}
            {['pending', 'publishing'].includes(job.publicationStatus ?? '') ? <p role="status" className="text-xs text-[var(--muted-foreground)]">{run.repairAgentEnabled ? 'Publishing draft PR in the background…' : 'Draft PR publication is paused while the repair agent is off for this run.'}</p> : <Button type="button" variant="outline" disabled={publishing || job.publicationBlocked || settings?.evidenceProtocolReady === false || !run.repairAgentEnabled || !settings?.publisherTokenConfigured || !permitsAutomationRepair(job.triage)} onClick={onPublish}>{publishing ? 'Queuing…' : job.publicationStatus === 'failed' ? 'Retry draft PR' : job.pullRequestUrl ? 'Update existing draft PR' : 'Create draft PR'}</Button>}
            {!permitsAutomationRepair(job.triage) && <p className="text-xs text-[var(--muted-foreground)]">Publishing requires a triage decision that authorizes an automation repair. Older patches remain available for review.</p>}
            {settings?.evidenceProtocolReady === false && <p className="text-xs text-[var(--muted-foreground)]">Draft publication awaits the QA-reviewed evaluation release. Investigation and QA feedback remain available.</p>}
            {!settings?.publisherTokenConfigured && <p className="text-xs text-[var(--muted-foreground)]">Save a GitHub publishing credential in <Link href={`/projects/${run.projectId}/settings/repair-agent`} className="underline">repair agent settings</Link>.</p>}
          </>}
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">{job.pullRequestUrl && job.publicationStatus === 'published' ? 'QA validation is still needed. Check out the PR branch, run the failed scenarios, and review the diff before merging.' : 'QA validation is still needed. Review the proposed diff below; after publication, check out the PR branch and run the failed scenarios before merging.'}</p>
          {job.publicationError && <p role="alert" className="text-xs text-[var(--destructive)]">{job.publicationError}</p>}
        </div>}
        {job.pullRequestUrl && job.status !== 'patch_ready' && <a href={job.pullRequestUrl} target="_blank" rel="noopener noreferrer" className="text-xs underline">Existing PR · previous proposal remains available for QA</a>}
        {job.status === 'queued' && settings?.workerOnline === false && <p className="text-sm text-[var(--muted-foreground)]">The worker is offline. Start the repair worker service to process this queue. <Link href={`/projects/${run.projectId}/settings/repair-agent`} className="underline underline-offset-2">Check worker settings</Link></p>}
        <AutomatedRepairUsage job={job} />
        <dl className="grid gap-3 text-xs sm:grid-cols-2">
          <div><dt className="text-[var(--muted-foreground)]">Inspected baseline</dt><dd className="mt-1 break-words font-mono text-[var(--foreground)]" title={job.sourceCommit ?? undefined}>{job.sourceBranch ?? 'branch not recorded'} · {job.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</dd></div>
          <div><dt className="text-[var(--muted-foreground)]">Failed execution revision</dt><dd className="mt-1 break-words font-mono text-[var(--foreground)]" title={job.executionCommit ?? undefined}>{job.executionCommit?.slice(0, 12) ?? 'not recorded'}</dd></div>
        </dl>
        {job.status === 'failed' && job.triage && (job.errorMessage || job.diagnosis) && <p role="alert" className="whitespace-pre-wrap break-words rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 p-3 text-sm text-[var(--destructive)]">{job.errorMessage || job.diagnosis}</p>}
        {job.triage && job.triage.protocolVersion !== 2 && <p className="text-xs text-[var(--muted-foreground)]">Historical classification: expectation sources were not verified under the current protocol. Revision will run fresh triage.</p>}
        {job.triage && <AutomatedRepairTriage triage={job.triage} />}
        <RepairCaseDecisions job={job} />
        {job.status !== 'failed' && job.triage && job.diagnosis && job.diagnosis.trim() !== job.triage.reasoning.trim() && <RepairDisclosure title="Worker report"><p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-[var(--foreground)]">{job.diagnosis}</p></RepairDisclosure>}
        {!job.triage && <p className="whitespace-pre-wrap break-words text-sm text-[var(--foreground)]">{job.diagnosis ?? job.errorMessage ?? job.statusMessage ?? 'Waiting for the repair worker.'}</p>}
        {job.result?.changedPaths?.length ? <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Changed files</h3><ul className="list-inside list-disc text-xs text-[var(--muted-foreground)]">{job.result.changedPaths.map((path) => <li key={path} className="break-words font-mono">{path}</li>)}</ul></div> : null}
        {job.result?.proposedClassification && <div><h3 className="mb-1 text-xs font-semibold text-[var(--foreground)]">Classification</h3><p className="text-xs text-[var(--muted-foreground)]">{formatClassification(job.result.proposedClassification)}</p></div>}
        {job.attempts?.length ? <RepairDisclosure title="Investigation attempts" count={job.attempts.length}>
          <ol className="flex flex-col gap-3">
            {job.attempts.map((attempt) => <li key={attempt.id ?? `${attempt.jobId}-${attempt.attemptNumber}`} className="rounded-[var(--rounded-sm)] border border-[var(--hairline)] bg-[var(--canvas-soft)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-[var(--foreground)]">Attempt #{attempt.attemptNumber}</span><Badge className={repairStatusClass(attempt.status)}>{formatAttemptStatus(attempt.status, attempt.phase)}</Badge></div>
              <p className="mt-2 text-xs text-[var(--muted-foreground)]">Started {formatDate(attempt.startedAt)} · {attempt.finishedAt ? `Finished ${formatDate(attempt.finishedAt)}` : 'In progress'}</p>
              <div className="mt-2"><RepairDisclosure title="Worker details"><dl className="mt-2 grid gap-x-4 gap-y-1 text-xs text-[var(--muted-foreground)] sm:grid-cols-2">
                <div><dt className="inline">Worker: </dt><dd className="inline break-all font-mono">{attempt.workerId ?? 'unknown'}</dd></div>
                <div><dt className="inline">Source: </dt><dd className="inline break-all font-mono">{attempt.sourceCommit?.slice(0, 12) ?? 'awaiting checkout'}</dd></div>
                <div><dt className="inline">Started: </dt><dd className="inline">{formatDate(attempt.startedAt)}</dd></div>
                <div><dt className="inline">Finished: </dt><dd className="inline">{attempt.finishedAt ? formatDate(attempt.finishedAt) : 'in progress'}</dd></div>
                {attempt.sessionId && <div><dt className="inline">Session: </dt><dd className="inline break-all font-mono">{attempt.sessionId}</dd></div>}
              </dl>
              {attempt.runtimeMetadata && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--muted-foreground)]">{Object.entries(attempt.runtimeMetadata).filter(([, value]) => value).map(([key, value]) => <span key={key} className="min-w-0 break-words"><span className="font-medium">{formatMetadataKey(key)}:</span> {value}</span>)}</div>}
              </RepairDisclosure></div>
              {attempt.result?.proposedClassification && <p className="mt-2 text-xs text-[var(--muted-foreground)]">Classification: {formatClassification(attempt.result.proposedClassification)}</p>}
              {attempt.publicationCommit && <p className="mt-2 break-all font-mono text-xs text-[var(--muted-foreground)]">Published head: {attempt.publicationCommit}</p>}
              {attempt.patchDiff && <RepairDisclosure title="This attempt’s proposed diff"><pre className="max-h-[320px] overflow-auto whitespace-pre font-mono text-xs">{attempt.patchDiff}</pre></RepairDisclosure>}
              {attempt.diagnosis && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-[var(--muted-foreground)]">{attempt.diagnosis}</p>}
            </li>)}
          </ol>
        </RepairDisclosure> : null}
        {job.status !== 'triaged' && canRetryRepair(run, job) && <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--rounded-md)] border border-[var(--hairline)] p-3">
          <div><h3 className="text-xs font-semibold text-[var(--foreground)]">Try investigation again</h3><p className="mt-1 text-xs text-[var(--muted-foreground)]">Start a new worker attempt for this job. Any patch remains unvalidated.</p></div>
          <Button type="button" variant="outline" disabled={retrying || !job.decisionContext} onClick={onRetry}>{retrying ? 'Retrying…' : 'Retry investigation'}</Button>{!job.decisionContext && <p className="text-xs text-[var(--muted-foreground)]">Use New investigation to reassess this legacy job with expectation sources.</p>}
        </div>}
        {job.patchDiff && <RepairDisclosure title="Proposed diff · needs QA" count={job.result?.changedPaths?.length}><pre className="max-h-[480px] overflow-auto whitespace-pre rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] p-3 font-mono text-xs leading-relaxed text-[var(--foreground)]">{job.patchDiff}</pre></RepairDisclosure>}
        <RepairQaReview runId={run.id} job={job} onChanged={onChanged} />
        {job.events?.length ? <RepairDisclosure title="Activity" count={job.events.length}><ol className="flex flex-col gap-2">{job.events.map((event) => <li key={event.id} className="flex items-start gap-2 text-xs"><span className="mt-1 size-1.5 shrink-0 rounded-full bg-[var(--accent)]" /><span className="min-w-0 flex-1 break-words text-[var(--muted-foreground)]">{event.message}</span><time className="shrink-0 text-[var(--muted-foreground)]">{new Date(event.createdAt).toLocaleTimeString()}</time></li>)}</ol></RepairDisclosure> : null}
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

function jobOutcome(job: AutomationRepairJob): { title: string; description: string } {
  if (job.status === 'queued') return { title: 'Waiting for worker', description: 'This job is queued. The background worker will pick it up when it is available.' };
  if (job.status === 'running') return { title: 'Investigation in progress', description: job.statusMessage ?? 'The agent is reviewing the source and recorded failure evidence. Progress updates automatically.' };
  if (job.status === 'patch_ready') return { title: job.pullRequestUrl && job.publicationStatus === 'published' ? 'Draft PR ready for QA' : 'Proposed fix ready', description: 'The agent prepared an automation change. It has not run the scenarios or validated the fix.' };
  if (job.status === 'triaged' && job.triage?.action === 'already_fixed') return { title: 'No new fix needed', description: 'The source fix is already present in the inspected baseline. No patch or PR was created. The original failed execution is preserved; QA can rerun the scenario to confirm.' };
  if (job.status === 'triaged' && job.triage?.action === 'retry') return { title: 'Retry recommended', description: 'Review the reasoning below before deciding whether to rerun the scenario. The agent has not started a retry.' };
  if (job.status === 'triaged') return { title: 'Further investigation needed', description: 'The evidence does not justify an automation fix. Review the classification and share the evidence with the team responsible for the application, environment, or test data.' };
  if (job.status === 'cancelled') return { title: 'Investigation cancelled', description: 'Review the activity history before starting another investigation.' };
  return { title: 'Investigation stopped', description: 'The worker could not complete this job. Review the reason below; an investigation retry starts a new worker attempt, without rerunning the test.' };
}
