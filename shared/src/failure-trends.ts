export type ExecutionPeriod =
  | { kind: 'last_days'; days: number }
  | { kind: 'custom'; from: string; to: string };
export interface ExecutionPeriodBounds { from: string; to: string }
export const MAX_FAILURE_TREND_DAYS = 366;
export function executionPeriodBounds(period: ExecutionPeriod, now = new Date()): ExecutionPeriodBounds {
  if (!period || typeof period !== 'object') throw new Error('An execution period is required');
  if (period.kind === 'last_days' && Number.isInteger(period.days) && period.days >= 1 && period.days <= MAX_FAILURE_TREND_DAYS && Object.keys(period).every((key) => key === 'kind' || key === 'days'))
    return { from: new Date(now.getTime() - period.days * 86_400_000).toISOString(), to: now.toISOString() };
  if (period.kind !== 'custom' || Object.keys(period).some((key) => !['kind', 'from', 'to'].includes(key)))
    throw new Error('Invalid execution period');
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
  if (typeof period.from !== 'string' || typeof period.to !== 'string' || !iso.test(period.from) || !iso.test(period.to))
    throw new Error('Execution period bounds must be UTC ISO timestamps');
  const from = new Date(period.from), to = new Date(period.to);
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) ||
      from.toISOString().slice(0, 10) !== period.from.slice(0, 10) ||
      to.toISOString().slice(0, 10) !== period.to.slice(0, 10) ||
      to.getTime() <= from.getTime() || to.getTime() - from.getTime() > MAX_FAILURE_TREND_DAYS * 86_400_000)
    throw new Error('Execution period must be increasing and at most 366 days');
  return { from: from.toISOString(), to: to.toISOString() };
}
export type FailureRankingSort = 'failure_count' | 'failure_percentage';
export interface FailureTrendConfig { period: ExecutionPeriod; sortBy?: FailureRankingSort }
export interface FailureTrendDay {
  day: string;
  passedCount: number;
  failedCount: number;
  errorCount: number;
  qualifyingCount: number;
  failureCount: number;
  failurePercentage: number | null;
}
export interface FailureTrendSeries {
  period: ExecutionPeriodBounds;
  evaluatedAt: string;
  days: FailureTrendDay[];
  excludedAmbiguousCount: number;
}
export interface RecurringFailureRow {
  key: string;
  testCaseId: number;
  tcRefId: string;
  title: string;
  sourceFingerprint: string;
  passedCount: number;
  failedCount: number;
  errorCount: number;
  qualifyingCount: number;
  failureCount: number;
  failurePercentage: number;
  latestFailureAt: string;
  currentHealth: import('./test-case-health').TestCaseHealthState | 'not_applicable';
}
export interface RecurringFailureRanking {
  period: ExecutionPeriodBounds;
  evaluatedAt: string;
  sortBy: FailureRankingSort;
  page: number;
  limit: number;
  total: number;
  rows: RecurringFailureRow[];
  excludedAmbiguousCount: number;
}
export interface FailureTrendContributor {
  itemId: number;
  runId: number;
  runName: string;
  executionId: number;
  executionIndex: number;
  finishedAt: string;
  outcome: 'passed' | 'failed' | 'error';
  testCaseId: number;
  tcRefId: string;
  title: string;
  externalUrl: string | null;
}
export interface FailureTrendContributors {
  period: ExecutionPeriodBounds;
  evaluatedAt: string;
  day: string | null;
  scenarioKey: string | null;
  page: number;
  limit: number;
  total: number;
  rows: FailureTrendContributor[];
}
