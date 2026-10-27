import { JOB_PLAN_PHASES, normalizeExecutionLayout } from '@/types';
import type { ExecutionLayout } from '@/types';

export const PHASE_EXECUTION_HELP =
  'Phases run sequentially from P0 to P4, then custom phases in configured order. Jobs within a phase run concurrently up to MAX_PARALLEL. NV_QA_PARALLEL sets the test workers inside each job.';

export function isStandardJobPhase(name: string): boolean {
  return JOB_PLAN_PHASES.some((phase) => phase === name.trim());
}

/** Match the runner: standard phases first; preserve the order of custom phases. */
export function orderPhasesForExecution<T>(phases: readonly T[], nameOf: (phase: T) => string): T[] {
  const rank = (phase: T) => {
    const index = JOB_PLAN_PHASES.findIndex((name) => name === nameOf(phase).trim());
    return index < 0 ? JOB_PLAN_PHASES.length : index;
  };
  return [...phases].sort((left, right) => rank(left) - rank(right));
}

/** Phases are derived from jobs; empty placeholders from the old editor cannot execute. */
export function normalizeJobLayoutForEditor(layout: ExecutionLayout): ExecutionLayout {
  const normalized = normalizeExecutionLayout(layout);
  const usedPhaseIds = new Set(normalized.jobs.map((job) => job.phaseId));
  return {
    ...normalized,
    phases: orderPhasesForExecution(
      (normalized.phases ?? []).filter((phase) => usedPhaseIds.has(phase.id)),
      (phase) => phase.name,
    ),
  };
}
