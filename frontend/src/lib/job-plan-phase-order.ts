import { JOB_PLAN_PHASES } from '@/types';

export const PHASE_EXECUTION_HELP =
  'Phases run sequentially from P0 to P4, then custom phases in configured order. Jobs within a phase may run in parallel.';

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
