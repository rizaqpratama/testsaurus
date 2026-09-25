import type {
  AutomationDashboardCounts,
  AutomationDashboardExecutionRef,
  AutomationDashboardHealthRow,
  AutomationDashboardHealthState,
  AutomationDashboardLatestOutcome,
  AutomationDashboardLatestStatus,
  AutomationDashboardSortBy,
  AutomationDashboardTrendPoint,
} from '@testsaurus/shared';

export type AutomationDashboardResultRow = {
  status: string;
  testCaseId: number;
  title: string;
  tcRefId: string;
  executionId: number;
  executionIndex: number;
  finishedAt: Date;
  branch: string | null;
  testRunId: number;
  testRunName: string;
  testSuiteId: number | null;
  errorLog: string | null;
};

const HEALTH_ORDER: Record<AutomationDashboardHealthState, number> = {
  failing: 0,
  flaky: 1,
  unknown: 2,
  healthy: 3,
};

const SCORED_STATUSES = new Set<AutomationDashboardLatestStatus>(['passed', 'failed', 'error']);

export function emptyCounts(): AutomationDashboardCounts {
  return { passed: 0, failed: 0, skipped: 0, error: 0 };
}

export function accumulateCount(counts: AutomationDashboardCounts, status: string): void {
  if (status === 'passed') counts.passed += 1;
  else if (status === 'failed') counts.failed += 1;
  else if (status === 'skipped') counts.skipped += 1;
  else if (status === 'error') counts.error += 1;
}

export function computeCounts(rows: AutomationDashboardResultRow[]): AutomationDashboardCounts {
  const counts = emptyCounts();
  for (const row of rows) accumulateCount(counts, row.status);
  return counts;
}

export function computeErrorRate(counts: AutomationDashboardCounts): number | null {
  const denominator = counts.passed + counts.failed + counts.error;
  if (denominator === 0) return null;
  return Math.round(((counts.failed + counts.error) / denominator) * 10000) / 100;
}

export function deriveHealthState(passed: number, failing: number): AutomationDashboardHealthState {
  if (passed === 0 && failing === 0) return 'unknown';
  if (passed > 0 && failing === 0) return 'healthy';
  if (passed === 0 && failing > 0) return 'failing';
  return 'flaky';
}

export function toUtcDateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function compareNewest(left: AutomationDashboardResultRow, right: AutomationDashboardResultRow): number {
  const timeDelta = right.finishedAt.getTime() - left.finishedAt.getTime();
  if (timeDelta !== 0) return timeDelta;
  return right.executionId - left.executionId;
}

export function trimErrorLog(errorLog: string | null | undefined): string | null {
  if (!errorLog?.trim()) return null;
  return errorLog.trim().split(/\r?\n/)[0].slice(0, 200);
}

export function computeLatestOutcome(caseRows: AutomationDashboardResultRow[]): AutomationDashboardLatestOutcome | null {
  const scored = caseRows.filter((row): row is AutomationDashboardResultRow & { status: AutomationDashboardLatestStatus } =>
    SCORED_STATUSES.has(row.status as AutomationDashboardLatestStatus),
  );
  if (!scored.length) return null;

  const newest = [...scored].sort(compareNewest)[0];
  const newestFailure = caseRows
    .filter((row) => row.status === 'failed' || row.status === 'error')
    .sort(compareNewest)[0];

  return {
    status: newest.status,
    finishedAt: newest.finishedAt.toISOString(),
    testRunId: newest.testRunId,
    executionId: newest.executionId,
    executionIndex: newest.executionIndex,
    testRunName: newest.testRunName,
    errorLog: trimErrorLog(newestFailure?.errorLog),
  };
}

export function collectExecutionRefs(rows: AutomationDashboardResultRow[]): AutomationDashboardExecutionRef[] {
  const byExecution = new Map<number, AutomationDashboardExecutionRef>();
  for (const row of rows) {
    if (byExecution.has(row.executionId)) continue;
    byExecution.set(row.executionId, {
      testRunId: row.testRunId,
      executionId: row.executionId,
      executionIndex: row.executionIndex,
      testRunName: row.testRunName,
      finishedAt: row.finishedAt.toISOString(),
    });
  }
  return Array.from(byExecution.values()).sort(
    (left, right) => right.finishedAt.localeCompare(left.finishedAt),
  );
}

export function computeTrend(rows: AutomationDashboardResultRow[]): AutomationDashboardTrendPoint[] {
  const byDay = new Map<string, AutomationDashboardResultRow[]>();
  for (const row of rows) {
    const day = toUtcDateString(row.finishedAt);
    const bucket = byDay.get(day) ?? [];
    bucket.push(row);
    byDay.set(day, bucket);
  }

  return Array.from(byDay.entries())
    .map(([date, dayRows]) => {
      const counts = computeCounts(dayRows);
      return {
        date,
        errorRate: computeErrorRate(counts),
        executionCount: new Set(dayRows.map((row) => row.executionId)).size,
      };
    })
    .sort((left, right) => left.date.localeCompare(right.date));
}

export function computeHealthRows(
  rows: AutomationDashboardResultRow[],
  q: string | null,
  sortBy: AutomationDashboardSortBy,
): AutomationDashboardHealthRow[] {
  const byCase = new Map<number, AutomationDashboardResultRow[]>();
  for (const row of rows) {
    const bucket = byCase.get(row.testCaseId) ?? [];
    bucket.push(row);
    byCase.set(row.testCaseId, bucket);
  }

  const needle = q?.trim().toLowerCase() ?? '';
  const healthRows: AutomationDashboardHealthRow[] = [];

  for (const [testCaseId, caseRows] of byCase) {
    const counts = computeCounts(caseRows);
    const passed = counts.passed;
    const failing = counts.failed + counts.error;
    const title = caseRows[0]?.title ?? '';
    const tcRefId = caseRows[0]?.tcRefId ?? null;

    if (needle) {
      const haystack = `${title} ${tcRefId ?? ''}`.toLowerCase();
      if (!haystack.includes(needle)) continue;
    }

    healthRows.push({
      testCaseId,
      title,
      tcRefId,
      health: deriveHealthState(passed, failing),
      failureRate: computeErrorRate(counts),
      counts,
      latest: computeLatestOutcome(caseRows),
      executions: collectExecutionRefs(caseRows),
    });
  }

  return sortHealthRows(healthRows, sortBy);
}

function isLatestFailing(latest: AutomationDashboardLatestOutcome | null): boolean {
  return latest?.status === 'failed' || latest?.status === 'error';
}

export function sortHealthRows(
  rows: AutomationDashboardHealthRow[],
  sortBy: AutomationDashboardSortBy,
): AutomationDashboardHealthRow[] {
  const sorted = [...rows];
  if (sortBy === 'failureRate') {
    return sorted.sort((left, right) => (right.failureRate ?? -1) - (left.failureRate ?? -1));
  }
  return sorted.sort((left, right) => {
    const latestDelta = Number(isLatestFailing(right.latest)) - Number(isLatestFailing(left.latest));
    if (latestDelta !== 0) return latestDelta;
    const healthDelta = HEALTH_ORDER[left.health] - HEALTH_ORDER[right.health];
    if (healthDelta !== 0) return healthDelta;
    return (right.failureRate ?? -1) - (left.failureRate ?? -1);
  });
}
