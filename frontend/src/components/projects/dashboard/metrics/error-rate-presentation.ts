import type { ErrorRateHistory, ErrorRateSnapshot } from '@testsaurus/shared';
import type { SeriesPoint } from '../views/NumericViews';
export function errorRateDetailsPath(projectId: number, snapshotId: number) {
  return `/projects/${projectId}/dashboard/error-rate/${snapshotId}`;
}
export interface CalculationRow {
  at: string;
  snapshot: ErrorRateSnapshot | null;
}
export function calculationRows(history: ErrorRateHistory): CalculationRow[] {
  const rows: CalculationRow[] = history.points.map((snapshot) => ({
    at: snapshot.calculatedAt,
    snapshot,
  }));
  const from = new Date(history.period.from).getTime(),
    to = new Date(history.period.to).getTime();
  for (const day of history.metadata.missingDays) {
    const at = Math.max(from, new Date(`${day}T00:00:00.000Z`).getTime());
    if (at < to) rows.push({ at: new Date(at).toISOString(), snapshot: null });
  }
  return rows.sort(
    (a, b) =>
      new Date(a.at).getTime() - new Date(b.at).getTime() ||
      (a.snapshot?.snapshotId ?? 0) - (b.snapshot?.snapshotId ?? 0),
  );
}
export function calculationSeries(history: ErrorRateHistory): SeriesPoint[] {
  return calculationRows(history).map((row) => ({
    at: row.at,
    value: row.snapshot?.failureRate ?? null,
    count: row.snapshot ? row.snapshot.failedCount + row.snapshot.errorCount : undefined,
    percentage: row.snapshot?.failureRate,
    id: row.snapshot?.snapshotId,
    label: row.snapshot
      ? `Calculation #${row.snapshot.snapshotId}, ${row.at}, ${row.snapshot.failureRate === null ? 'unavailable' : `${row.snapshot.failureRate}%`}`
      : `${row.at.slice(0, 10)}: no saved calculation`,
  }));
}
