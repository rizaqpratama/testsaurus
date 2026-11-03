/** Periods select saved calculation timestamps, never raw execution timestamps. */
export type CalculationPeriod =
  | { kind: 'last_days'; days: number }
  | { kind: 'custom'; from: string; to: string };
export interface CalculationBounds {
  from: string;
  to: string;
}
export interface ErrorRateSnapshot {
  snapshotId: number;
  calculatedAt: string;
  selectedRunCount: number;
  contributingRunCount: number;
  executedCount: number;
  failedCount: number;
  errorCount: number;
  failureRate: number | null;
}
export interface ErrorRateHistory {
  period: CalculationBounds;
  points: ErrorRateSnapshot[];
  latest: ErrorRateSnapshot | null;
  latestOverall: ErrorRateSnapshot | null;
  metadata: {
    retentionDays: number;
    oldestRetainedAt: string | null;
    newestRetainedAt: string | null;
    partialHistory: boolean;
    missingDays: string[];
  };
  current: {
    availability: import('./index').AutomationFailureRateAvailability;
    selectedRunCount: number;
    calculatedAt: string | null;
    selectionsChangedAt: string | null;
  };
}
export interface ErrorRateContributor {
  id: number;
  testRunId: number;
  testRunName: string;
  executionId: number;
  executionIndex: number;
  finishedAt: string;
  executedCount: number;
  failedCount: number;
  errorCount: number;
  failureRate: number;
  navigation: { available: boolean; externalUrl: string | null };
}
export interface ErrorRateContributors {
  snapshot: ErrorRateSnapshot;
  rows: ErrorRateContributor[];
  pagination: { page: number; limit: number; total: number; pages: number };
  evidence: {
    complete: boolean;
    executedCount: number;
    failedCount: number;
    errorCount: number;
    contributingRunCount: number;
  };
}
/** Aggregates of all saved contributor builds, independent of build pagination. */
export interface ErrorRateRunSummary {
  testRunId: number;
  testRunName: string;
  buildCount: number;
  executedCount: number;
  failedCount: number;
  errorCount: number;
  failureRate: number | null;
}
export interface ErrorRateRuns {
  snapshot: ErrorRateSnapshot;
  runs: ErrorRateRunSummary[];
  buildCount: number;
  evidence: ErrorRateContributors['evidence'];
}
export const MAX_CALCULATION_PERIOD_DAYS = 396;
export function calculationBounds(
  period: CalculationPeriod,
  now = new Date(),
): CalculationBounds {
  if (!period || typeof period !== 'object')
    throw new Error('A calculation period is required');
  if (
    period.kind === 'last_days' &&
    Number.isInteger(period.days) &&
    period.days >= 1 &&
    period.days <= MAX_CALCULATION_PERIOD_DAYS &&
    Object.keys(period).every((k) => ['kind', 'days'].includes(k))
  ) {
    return {
      from: new Date(now.getTime() - period.days * 86400000).toISOString(),
      to: now.toISOString(),
    };
  }
  if (
    period.kind !== 'custom' ||
    !Object.keys(period).every((k) => ['kind', 'from', 'to'].includes(k))
  )
    throw new Error('Invalid calculation period');
  const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  if (
    typeof period.from !== 'string' ||
    typeof period.to !== 'string' ||
    !utc.test(period.from) ||
    !utc.test(period.to)
  )
    throw new Error('Period bounds must be UTC ISO timestamps');
  const from = new Date(period.from),
    to = new Date(period.to);
  const duration = to.getTime() - from.getTime();
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > MAX_CALCULATION_PERIOD_DAYS * 86400000 ||
    from.toISOString().slice(0, 10) !== period.from.slice(0, 10) ||
    to.toISOString().slice(0, 10) !== period.to.slice(0, 10)
  )
    throw new Error('Period must be increasing and at most 396 days');
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Current policy; historical snapshot counts are never edited by these events. */
export interface ErrorRateBuildExclusion {
  id: number;
  projectId: number;
  testRunId: number;
  executionId: number;
  testRunName: string;
  executionIndex: number;
  excluded: boolean;
  reason: string;
  actorId: number;
  actorName: string;
  changedAt: string;
}
