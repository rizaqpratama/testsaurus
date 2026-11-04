'use client';

import type { ExecutionPlanSummary } from '@/types';
import { orderPhasesForExecution, PHASE_EXECUTION_HELP } from '@/lib/job-plan-phase-order';

interface ExecutionPlanPanelProps {
  summary: ExecutionPlanSummary | null;
  variant: 'snapshot' | 'preview';
  planKey?: string | null;
  executionIndex?: number;
}

export default function ExecutionPlanPanel({
  summary,
  variant,
  planKey,
  executionIndex,
}: ExecutionPlanPanelProps) {
  const title = variant === 'snapshot'
    ? executionIndex != null
      ? `Execution plan — Build #${executionIndex}`
      : 'Execution plan'
    : 'Next execution plan';

  if (!summary) {
    return (
      <section
        className="flex flex-col gap-2 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
        data-testid="execution-plan-panel"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">{title}</h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            {planKey
              ? 'This build has no snapshotted job plan yet. Dispatch to GitHub to apply the configured plan.'
              : 'Configure phases and job groups on this test run before dispatch.'}
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="flex flex-col gap-4 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] p-4"
      data-testid="execution-plan-panel"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-[var(--title-sm)] font-semibold text-[var(--ink)]">{title}</h2>
        <p className="text-sm text-[var(--muted-foreground)]">
          Plan <span className="font-semibold text-[var(--foreground)]">{summary.planKey}</span>
          {' · '}
          branch <span className="font-mono text-xs text-[var(--foreground)]">{summary.branchName}</span>
          {summary.requestedBranch !== summary.branchName && (
            <>
              {' '}
              (requested <span className="font-mono text-xs">{summary.requestedBranch}</span>)
            </>
          )}
        </p>
      </div>

      <div className="flex flex-col gap-4">
        {(summary.phased && !summary.explicitPhaseOrder
          ? orderPhasesForExecution(summary.phases, (phase) => phase.phase)
          : summary.phases).map((phase) => (
          <div key={phase.phase} className="flex flex-col gap-2" data-testid={`execution-plan-phase-${phase.phase}`}>
            <h3 className="text-sm font-semibold text-[var(--ink)]">Phase {phase.phase}</h3>
            <ul className="flex flex-col gap-2">
              {phase.jobs.map((job) => (
                <li
                  key={`${phase.phase}-${job.name}`}
                  className="rounded-[var(--rounded-md)] border border-[var(--hairline)] bg-[var(--canvas-soft)] px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--foreground)]">{job.name}</span>
                    <span className="inline-flex rounded-full border border-[var(--border-medium)] bg-[var(--surface-400)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted-foreground)]">
                      {job.automationMode}
                    </span>
                  </div>
                  {job.assignedCaseCount != null ? (
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      {job.assignedCaseCount} case assignment{job.assignedCaseCount === 1 ? '' : 's'}
                    </p>
                  ) : null}
                  {job.routingGroupLabels?.length ? (
                    <div className="mt-1 text-xs text-[var(--muted-foreground)]">
                      <span>Routes: </span>
                      {job.routingGroupLabels.map((label, index) => (
                        <span key={`${job.name}-route-${index}`}>
                          {index > 0 ? <span className="text-[var(--muted-foreground)]"> · or · </span> : null}
                          <span>{label}</span>
                        </span>
                      ))}
                    </div>
                  ) : job.routingTagNames?.length ? (
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      Routes: {job.routingTagNames.join('  or  ')}
                    </p>
                  ) : null}
                  {job.compiledCaseCount != null ? (
                    <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                      {job.compiledCaseCount} case{job.compiledCaseCount === 1 ? '' : 's'} compiled for this build
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <p className="rounded-[var(--rounded-md)] bg-[var(--canvas-soft)] px-3 py-2 text-xs text-[var(--muted-foreground)]">
        {summary.phased
          ? summary.explicitPhaseOrder ? 'Phases run sequentially in the saved order. Jobs within a phase may run in parallel.' : PHASE_EXECUTION_HELP
          : 'Jobs run in YAML list order as one batch (legacy). Phase labels are shown for reference only.'}
      </p>
    </section>
  );
}
