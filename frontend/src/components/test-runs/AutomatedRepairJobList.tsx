'use client';

import { CircleDot, Clock3, LoaderCircle, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { AutomationRepairJob } from '@/lib/api/automation-repairs';

export function repairStatusLabel(job: AutomationRepairJob): string {
  if (job.status === 'queued') return 'Waiting for worker';
  if (job.status === 'running') return job.statusMessage || job.phase.replaceAll('_', ' ');
  if (job.status === 'triaged') return job.triage?.action === 'already_fixed' ? 'Already fixed in baseline' : job.triage?.action === 'retry' ? 'Retry recommended' : job.triage?.action === 'investigate' ? 'Investigation recommended' : 'More evidence needed';
  if (job.status === 'patch_ready') return 'Patch ready · unvalidated';
  if (job.status === 'needs_human') return 'Needs human review';
  if (job.status === 'cancelled') return 'Cancelled';
  return 'Failed';
}

export function repairStatusClass(status: AutomationRepairJob['status']): string {
  if (status === 'patch_ready') return 'border-[var(--chart-2)]/30 bg-[var(--chart-2)]/10 text-[var(--success-ink)]';
  if (status === 'running') return 'border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--foreground)]';
  if (status === 'failed' || status === 'needs_human') return 'border-[var(--destructive)]/30 bg-[var(--destructive)]/10 text-[var(--destructive)]';
  return 'border-[var(--hairline)] bg-[var(--canvas-soft)] text-[var(--muted-foreground)]';
}

function dateLabel(value: string | Date): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? String(value) : date.toLocaleString();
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
        <div><h2 className="text-base font-semibold text-[var(--foreground)]">Repair jobs</h2><p className="mt-1 text-xs text-[var(--muted-foreground)]">Persisted in Testsaurus; progress refreshes automatically.</p></div>
        <button type="button" className="rounded-[var(--rounded-sm)] p-2 text-[var(--muted-foreground)] hover:bg-[var(--canvas-soft)] hover:text-[var(--foreground)]" onClick={onRefresh} aria-label="Refresh repair jobs"><RefreshCw aria-hidden="true" className="size-4" /></button>
      </div>
      <div className="flex flex-col gap-2 p-4 sm:p-5">
        {loading ? <p className="text-sm text-[var(--muted-foreground)]">Loading repair jobs…</p> : jobs.length === 0 ? <p className="text-sm text-[var(--muted-foreground)]">No repair jobs have been created for this execution.</p> : jobs.map((job) => (
          <button key={job.id} type="button" onClick={() => onSelect(job.id)} className={`flex w-full items-start gap-3 rounded-[var(--rounded-md)] border p-3 text-left ${selectedJobId === job.id ? 'border-[var(--accent)]/40 bg-[var(--accent)]/5' : 'border-[var(--hairline)] hover:bg-[var(--canvas-soft)]'}`}>
            {job.status === 'running' ? <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin text-[var(--accent)]" /> : job.status === 'queued' ? <Clock3 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" /> : <CircleDot aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-[var(--muted-foreground)]" />}
            <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium text-[var(--foreground)]">Repair #{job.id}</span><Badge className={repairStatusClass(job.status)}>{repairStatusLabel(job)}</Badge></span><span className="mt-1 block text-xs text-[var(--muted-foreground)]">{dateLabel(job.createdAt)} · attempt {job.attemptCount || 0}</span></span>
          </button>
        ))}
      </div>
    </section>
  );
}
