'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronRight, Circle, Search, CheckCircle2, XCircle, Loader2, Clock3, PanelLeftClose, PanelLeft } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useExpedioJobStatus } from '@/hooks/useExpedioJobStatus';

interface ExpedioRunnerSidebarProps {
  buildKey: string;
  projectId: number;
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === 'completed'
      ? 'bg-[var(--semantic-success)]'
      : status === 'failed'
      ? 'bg-[var(--semantic-error)]'
      : status === 'running'
      ? 'bg-[var(--timeline-grep)]'
      : 'bg-[var(--muted-soft)]';

  return <Circle className={cn('size-2 fill-current', color)} />;
}

function JobStatusIcon({ status }: { status: string }) {
  const value = status.toLowerCase();
  if (value === 'completed' || value === 'success') {
    return <CheckCircle2 className="size-3.5 text-[var(--semantic-success)]" />;
  }
  if (value === 'failed' || value === 'error') {
    return <XCircle className="size-3.5 text-[var(--semantic-error)]" />;
  }
  if (value === 'running' || value === 'in progress' || value === 'executing') {
    return <Loader2 className="size-3.5 animate-spin text-[var(--timeline-grep)]" />;
  }
  return <Clock3 className="size-3.5 text-[var(--muted-foreground)]" />;
}

function PhaseNode({
  phaseName,
  queues,
  buildKey,
  projectId,
}: {
  phaseName: string;
  queues: { name: string; jobs: { name: string; shortName: string; status: string }[] }[];
  buildKey: string;
  projectId: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const pathname = usePathname();

  const hasRunning = queues.some((q) => q.jobs.some((j) => j.status === 'running'));
  const hasFailed = queues.some((q) => q.jobs.some((j) => j.status === 'failed'));
  const hasCompleted = queues.some((q) => q.jobs.some((j) => j.status === 'completed'));

  return (
    <div className="rounded-[var(--rounded-md)] border border-[var(--hairline-soft)] bg-[var(--surface-card)]">
      <button
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 rounded-[var(--rounded-md)] px-3 py-2 text-left transition-colors hover:bg-[var(--canvas-soft)]"
      >
        <span className="shrink-0">
          {expanded ? (
            <ChevronDown className="size-3 text-[var(--muted)]" />
          ) : (
            <ChevronRight className="size-3 text-[var(--muted)]" />
          )}
        </span>
        <span className="flex items-center gap-1.5">
          {hasRunning ? (
            <Circle className="size-2 fill-[var(--timeline-grep)] text-[var(--timeline-grep)] animate-pulse" />
          ) : hasFailed ? (
            <Circle className="size-2 fill-[var(--semantic-error)] text-[var(--semantic-error)]" />
          ) : hasCompleted ? (
            <Circle className="size-2 fill-[var(--semantic-success)] text-[var(--semantic-success)]" />
          ) : null}
        </span>
        <span className="text-[11px] font-medium text-[var(--ink)]">{phaseName}</span>
      </button>

      {expanded && (
        <div className="border-t border-[var(--hairline-soft)] px-2 py-2">
          {queues.map((queue) => (
            <div key={queue.name} className="mt-1">
              <div className="px-2 py-1 text-[11px] font-medium text-[var(--muted)]">
                {queue.name}
              </div>
              <div className="space-y-0.5 pl-2">
                {queue.jobs.map((job) => {
                  const href = `/projects/${projectId}/expedio-runner/${encodeURIComponent(buildKey)}/${encodeURIComponent(phaseName)}/${encodeURIComponent(queue.name)}/${encodeURIComponent(job.shortName)}`;
                  const isActive = pathname === href;
                  const label =
                    job.name && job.shortName && job.name !== job.shortName
                      ? `${job.name} (${job.shortName})`
                      : (job.name || job.shortName);
                  return (
                    <Link
                      key={job.shortName}
                      href={href}
                      className={cn(
                        'flex items-center gap-2 rounded-[var(--rounded-sm)] px-2 py-1.5 text-[var(--body-sm)] transition-colors',
                        isActive
                          ? 'bg-[var(--surface-strong)] text-[var(--ink)]'
                          : 'text-[var(--body)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]'
                      )}
                    >
                      <JobStatusIcon status={job.status} />
                      <span className="truncate text-[11px]">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface ExpedioRunnerSidebarContentProps {
  buildKey: string;
  projectId: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function ExpedioRunnerSidebarContent({ buildKey, projectId, collapsed, onToggleCollapse }: ExpedioRunnerSidebarContentProps) {
  const { phases, isLoading, isConnected, error } = useExpedioJobStatus(buildKey);
  const [search, setSearch] = useState('');

  const normalizedSearch = search.trim().toLowerCase();
  const visiblePhases = useMemo(() => {
    if (!normalizedSearch) return phases;
    return phases
      .map((phase) => {
        const visibleQueues = phase.queues
          .map((queue) => {
            const visibleJobs = queue.jobs.filter((job) => {
              const jobName = (job.name ?? '').toLowerCase();
              const short = (job.shortName ?? '').toLowerCase();
              return jobName.includes(normalizedSearch) || short.includes(normalizedSearch);
            });
            return { ...queue, jobs: visibleJobs };
          })
          .filter((queue) => queue.jobs.length > 0);
        return { ...phase, queues: visibleQueues };
      })
      .filter((phase) => phase.queues.length > 0);
  }, [phases, normalizedSearch]);

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-2 border-b border-[var(--border)] p-2">
        <button
          onClick={onToggleCollapse}
          className="flex size-8 items-center justify-center rounded-[var(--rounded-sm)] text-[var(--muted)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]"
          title="Expand sidebar"
        >
          <PanelLeft className="size-4" />
        </button>
        <div className="inline-flex items-center gap-1.5 rounded-[var(--rounded-pill)] bg-[var(--surface-100)] px-2 py-0.5">
          <span
            className={cn(
              'size-1.5 rounded-full',
              isConnected ? 'bg-[var(--semantic-success)]' : isLoading ? 'bg-[var(--timeline-grep)] animate-pulse' : 'bg-[var(--muted-soft)]'
            )}
          />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="shrink-0 border-b border-[var(--border)] px-3 py-2.5">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-[var(--foreground)]">Expedio Runner</p>
          <button
            onClick={onToggleCollapse}
            className="flex size-6 items-center justify-center rounded-[var(--rounded-sm)] text-[var(--muted)] hover:bg-[var(--canvas-soft)] hover:text-[var(--ink)]"
            title="Collapse sidebar"
          >
            <PanelLeftClose className="size-3.5" />
          </button>
        </div>
        <p className="mt-1 truncate text-xs text-[var(--muted-foreground)]">{buildKey}</p>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search jobs"
            className="h-8 w-full rounded-md border border-[var(--border)] bg-[var(--surface-100)] py-1 pl-8 pr-2 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
          />
        </div>
        {error && (
          <p className="mt-2 text-xs text-[var(--semantic-error)]">{error}</p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1.5">
        <p className="mb-1 px-2 text-[11px] font-semibold tracking-[0.5px] text-[var(--muted-foreground)] uppercase">Phases and Jobs</p>
        {visiblePhases.length === 0 && !isLoading ? (
          <p className="rounded-md border border-dashed border-[var(--border)] px-2 py-4 text-center text-xs text-[var(--muted-foreground)]">
            {normalizedSearch ? 'No jobs match your search' : 'No jobs yet'}
          </p>
        ) : (
          <div className="space-y-1.5">
            {visiblePhases.map((phase) => (
              <PhaseNode
                key={phase.phaseName}
                phaseName={phase.phaseName}
                queues={phase.queues}
                buildKey={buildKey}
                projectId={projectId}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

export default function ExpedioRunnerSidebar({ buildKey, projectId }: ExpedioRunnerSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside
      className={cn(
        'flex h-full flex-col overflow-hidden border-r border-[var(--border)] bg-[var(--sidebar)] transition-all duration-200',
        collapsed ? 'w-12 shrink-0' : 'w-72 shrink-0'
      )}
    >
      <ExpedioRunnerSidebarContent
        buildKey={buildKey}
        projectId={projectId}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
      />
    </aside>
  );
}
