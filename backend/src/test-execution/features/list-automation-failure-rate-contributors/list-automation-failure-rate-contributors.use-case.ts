import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ErrorRateContributors } from '@testsaurus/shared';
import { In, Repository } from 'typeorm';
import { reconcileEvidence, requireSnapshot, savedSnapshot } from '../../domain/automation-failure-rate-snapshots';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../../domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from '../../domain/project-automation-failure-rate-source.entity';
import { TestRunExecution } from '../../domain/test-run-execution.entity';
import { TestRun } from '../../domain/test-run.entity';

@Injectable()
export class ListAutomationFailureRateContributorsUseCase {
  constructor(
    @InjectRepository(Snapshot) private readonly snapshots: Repository<Snapshot>,
    @InjectRepository(Source) private readonly sources: Repository<Source>,
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    @InjectRepository(TestRunExecution) private readonly executions: Repository<TestRunExecution>,
  ) {}

  async execute(input: { projectId: number; snapshotId: number; page?: number; limit?: number; testRunId?: number }): Promise<ErrorRateContributors> {
    const { projectId, snapshotId, testRunId } = input;
    const page = input.page ?? 1;
    const limit = input.limit ?? 20;
    if (testRunId !== undefined && (!Number.isSafeInteger(testRunId) || testRunId < 1))
      throw new BadRequestException('Invalid contributor test run');
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new BadRequestException('Invalid contributor pagination');
    const snapshot = await requireSnapshot(this.snapshots, projectId, snapshotId);
    if (testRunId !== undefined && !await this.sources.existsBy({ snapshotId, testRunId }))
      throw new NotFoundException('Test run has no saved contributors in this calculation');
    const [rows, total] = await this.sources.findAndCount({
      where: { snapshotId, ...(testRunId === undefined ? {} : { testRunId }) },
      order: testRunId === undefined
        ? { testRunId: 'ASC', executionIndex: 'DESC', id: 'ASC' }
        : { finishedAt: 'DESC', executionIndex: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    const aggregate = await this.sources
      .createQueryBuilder('source')
      .select('COALESCE(SUM(source.executedCount), 0)', 'executed')
      .addSelect('COALESCE(SUM(source.failedCount), 0)', 'failed')
      .addSelect('COALESCE(SUM(source.errorCount), 0)', 'error')
      .addSelect('COUNT(DISTINCT source.testRunId)', 'runs')
      .where('source.snapshotId = :snapshotId', { snapshotId })
      .getRawOne();
    const liveRuns = rows.length
      ? await this.runs.find({
          where: {
            projectId,
            id: In([...new Set(rows.map((r) => r.testRunId))]),
          },
          select: ['id'],
        })
      : [];
    const liveExecutions = liveRuns.length
      ? await this.executions.find({
          where: {
            id: In(rows.map((r) => r.executionId)),
            testRunId: In(liveRuns.map((r) => r.id)),
          },
          select: ['id', 'testRunId', 'executionIndex', 'githubWorkflowUrl'],
        })
      : [];
    const evidence = {
      executedCount: Number(aggregate?.executed ?? 0),
      failedCount: Number(aggregate?.failed ?? 0),
      errorCount: Number(aggregate?.error ?? 0),
      contributingRunCount: Number(aggregate?.runs ?? 0),
    };
    return {
      snapshot: savedSnapshot(snapshot),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      evidence: reconcileEvidence(snapshot, evidence),
      rows: rows.map((r) => {
        const live = liveExecutions.find(
          (e) =>
            e.id === r.executionId &&
            e.testRunId === r.testRunId &&
            e.executionIndex === r.executionIndex,
        );
        return {
          id: r.id,
          testRunId: r.testRunId,
          testRunName: r.testRunName,
          executionId: r.executionId,
          executionIndex: r.executionIndex,
          finishedAt: r.finishedAt.toISOString(),
          executedCount: r.executedCount,
          failedCount: r.failedCount,
          errorCount: r.errorCount,
          failureRate: Number(r.failureRate),
          navigation: {
            available: !!live,
            externalUrl: live?.githubWorkflowUrl ?? null,
          },
        };
      }),
    };
  }
}
