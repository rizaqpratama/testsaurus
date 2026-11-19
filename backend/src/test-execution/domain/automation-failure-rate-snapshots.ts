import { NotFoundException } from '@nestjs/common';
import type { ErrorRateContributors, ErrorRateSnapshot } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from './project-automation-failure-rate-snapshot.entity';

export function savedSnapshot(row: Snapshot): ErrorRateSnapshot {
  return {
    snapshotId: row.id,
    calculatedAt: row.calculatedAt.toISOString(),
    selectedRunCount: row.selectedRunCount,
    contributingRunCount: row.contributingRunCount,
    executedCount: row.executedCount,
    failedCount: row.failedCount,
    errorCount: row.errorCount,
    failureRate: row.failureRate === null ? null : Number(row.failureRate),
  };
}

export async function requireSnapshot(snapshots: Repository<Snapshot>, projectId: number, snapshotId: number): Promise<Snapshot> {
  const snapshot = await snapshots.findOne({ where: { id: snapshotId, projectId } });
  if (!snapshot) throw new NotFoundException('Calculation snapshot is unavailable or expired');
  return snapshot;
}

/** Compares evidence rebuilt from saved sources with the snapshot totals. */
export function reconcileEvidence(
  snapshot: Snapshot,
  counts: Omit<ErrorRateContributors['evidence'], 'complete'>,
): ErrorRateContributors['evidence'] {
  return {
    ...counts,
    complete:
      counts.executedCount === snapshot.executedCount &&
      counts.failedCount === snapshot.failedCount &&
      counts.errorCount === snapshot.errorCount &&
      counts.contributingRunCount === snapshot.contributingRunCount,
  };
}
