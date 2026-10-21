'use client';

import { CircleDot, Clock3, LoaderCircle, RefreshCw } from 'lucide-react';
import Button from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import type { AutomationRepairJob } from '@/lib/api/automation-repairs';
import { automationFixRecommendedCount, repairTitle } from '@/lib/repair-handoff';

export function repairStatusLabel(job: AutomationRepairJob): string {
  if (job.status === 'queued') return job.repairRequested ? 'Draft PR requested' : 'Waiting for worker';
  if (job.status === 'running') return job.repairRequested ? 'Preparing draft PR' : job.phase.replaceAll('_', ' ');
  if (job.status === 'triaged' && job.protocolVersion === 2)
    return !job.repairRequested && job.progress?.complete !== false && automationFixRecommendedCount(job) === 0 ? 'Investigation complete' : 'Ready for QA review';
  if (job.status === 'triaged') return job.triage?.action === 'already_fixed' ? 'Already fixed' : job.triage?.action === 'retry' ? 'Retry recommended' : job.triage?.action === 'investigate' ? 'Needs investigation' : 'More evidence needed';
  if (job.status === 'patch_ready') return job.pullRequestUrl ? 'Draft PR ready' : job.publicationStatus === 'failed' ? 'Publishing failed' : ['pending', 'publishing'].includes(job.publicationStatus ?? '') ? 'Creating draft PR' : 'Ready for review';
  if (job.status === 'needs_human') return job.repairRequested ? 'No PR prepared' : 'Needs human review';
  if (job.status === 'cancelled') return 'Cancelled';
  return 'Investigation failed';
}

export function repairStatusClass(status: AutomationRepairJob['status'], publication?: AutomationRepairJob['publicationStatus']): string {
  if (status === 'failed' || publication === 'failed') return 'border-[var(--destructive)]/30 bg-[var(--destructive)]/10 text-[var(--destructive)]';
  if (status === 'patch_ready' && (publication === 'off' || !publication)) return 'border-[var(--semantic-warning)]/40 bg-[var(--semantic-warning)]/10 text-[var(--foreground)]';
  if (status === 'running') return 'border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--foreground)]';
  if (status === 'needs_human') return 'border-[var(--destructive)]/30 bg-[var(--destructive)]/10 text-[var(--destructive)]';
  return 'border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--muted-foreground)]';
}

function dateLabel(value: string | Date): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? String(value) : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
}

export function AutomatedRepairJobList({
  jobs,
  loading,
  selectedJobId,
  onSelect,
  onRefresh,
}: {
  jobs: AutomationRepairJob[];
  loading: boolean;
  selectedJobId: number | null;
  onSelect: (jobId: number) => void;
  onRefresh: () => void;
}) {
  return (
    <section className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--hairline)] p-4 sm:p-5">
        <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair history</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">Select a job to review its outcome. Progress updates automatically.</p></div>
        <Button type="button" variant="ghost" size="icon" onClick={onRefresh} aria-label="Refresh repair jobs"><RefreshCw aria-hidden="true" /></Button>
      </div>
      <div className="grid max-h-80 gap-2 overflow-y-auto p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
        {loading && jobs.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">Loading repair jobs…</p> : jobs.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">No repair jobs have been created for this execution.</p> : jobs.map((job) => (
          <button key={job.id} type="button" onClick={() => onSelect(job.id)} aria-pressed={selectedJobId === job.id} aria-label={`Repair #${job.id} ${repairStatusLabel(job)}: ${repairTitle(job)}`} className={cn("flex w-full items-start gap-3 rounded-[var(--rounded-md)] border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]", selectedJobId === job.id ? "border-[var(--primary)] bg-[var(--canvas-soft)] ring-1 ring-[var(--primary)]" : "border-[var(--hairline)] hover:bg-[var(--canvas-soft)]")}>
            {job.status === 'running' ? <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none text-[var(--accent)]" /> : job.status === 'queued' ? <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" /> : <CircleDot aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" />}
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0 break-words text-sm font-medium text-[var(--foreground)]">{repairTitle(job)}</span><Badge className={repairStatusClass(job.status, job.publicationStatus)}>{repairStatusLabel(job)}</Badge></span><span className="mt-1 block text-xs text-[var(--muted-foreground)]">Repair #{job.id} · {job.cases?.length ?? 0} cases · {dateLabel(job.createdAt)}</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}
