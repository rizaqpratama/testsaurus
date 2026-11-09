import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ErrorRateRuns } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { reconcileEvidence, requireSnapshot, savedSnapshot } from '../../domain/automation-failure-rate-snapshots';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../../domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from '../../domain/project-automation-failure-rate-source.entity';

@Injectable()
export class ListAutomationFailureRateRunsUseCase {
  constructor(
    @InjectRepository(Snapshot) private readonly snapshots: Repository<Snapshot>,
    @InjectRepository(Source) private readonly sources: Repository<Source>,
  ) {}

  async execute(input: { projectId: number; snapshotId: number }): Promise<ErrorRateRuns> {
    const { projectId, snapshotId } = input;
    const snapshot = await requireSnapshot(this.snapshots, projectId, snapshotId);
    const groups = await this.sources
      .createQueryBuilder('source')
      .select('source.testRunId', 'testRunId')
      .addSelect('MIN(source.testRunName)', 'testRunName')
      .addSelect('COUNT(*)', 'buildCount')
      .addSelect('SUM(source.executedCount)', 'executedCount')
      .addSelect('SUM(source.failedCount)', 'failedCount')
      .addSelect('SUM(source.errorCount)', 'errorCount')
      .where('source.snapshotId = :snapshotId', { snapshotId })
      .groupBy('source.testRunId')
      .orderBy('source.testRunId', 'ASC')
      .getRawMany();
    const runs = groups.map((group) => {
      const executedCount = Number(group.executedCount);
      const failedCount = Number(group.failedCount);
      const errorCount = Number(group.errorCount);
      return {
        testRunId: Number(group.testRunId),
        testRunName: group.testRunName,
        buildCount: Number(group.buildCount),
        executedCount,
        failedCount,
        errorCount,
        failureRate: executedCount ? (failedCount + errorCount) / executedCount * 100 : null,
      };
    });
    return {
      snapshot: savedSnapshot(snapshot),
      runs,
      buildCount: runs.reduce((sum, run) => sum + run.buildCount, 0),
      evidence: reconcileEvidence(snapshot, {
        executedCount: runs.reduce((sum, run) => sum + run.executedCount, 0),
        failedCount: runs.reduce((sum, run) => sum + run.failedCount, 0),
        errorCount: runs.reduce((sum, run) => sum + run.errorCount, 0),
        contributingRunCount: runs.length,
      }),
    };
  }
}
