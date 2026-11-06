import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  calculationBounds,
  type CalculationBounds,
  type ErrorRateSnapshot,
  type ErrorRateHistory,
  type ErrorRateContributors,
  type ErrorRateRuns,
} from '@testsaurus/shared';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../test-execution/domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from '../test-execution/domain/project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from '../test-execution/domain/project-automation-reporting-settings.entity';
import { AutomationReportingService } from './automation-reporting.service';
import { TestRun } from '../test-execution/domain/test-run.entity';
import { TestRunExecution } from '../test-execution/domain/test-run-execution.entity';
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
@Injectable()
export class AutomationReportingReader {
  constructor(
    @InjectRepository(Snapshot)
    private readonly snapshots: Repository<Snapshot>,
    @InjectRepository(Source) private readonly sources: Repository<Source>,
    @InjectRepository(ProjectAutomationReportingSettings)
    private readonly settings: Repository<ProjectAutomationReportingSettings>,
    @InjectRepository(TestRun) private readonly runs: Repository<TestRun>,
    @InjectRepository(TestRunExecution)
    private readonly executions: Repository<TestRunExecution>,
    private readonly reporting: AutomationReportingService,
  ) {}
  async history(
    projectId: number,
    input: CalculationBounds,
  ): Promise<ErrorRateHistory> {
    let period: CalculationBounds;
    try {
      period = calculationBounds({ kind: 'custom', ...input });
    } catch (e) {
      throw new BadRequestException(e.message);
    }
    const [rows, oldest, newest, current, settings] = await Promise.all([
      this.snapshots
        .createQueryBuilder('snapshot')
        .where('snapshot.projectId = :projectId', { projectId })
        .andWhere(
          'snapshot.calculatedAt >= :from AND snapshot.calculatedAt < :to',
          { from: new Date(period.from), to: new Date(period.to) },
        )
        .orderBy('snapshot.calculatedAt', 'ASC')
        .addOrderBy('snapshot.id', 'ASC')
        .take(2001)
        .getMany(),
      this.snapshots.findOne({
        where: { projectId },
        order: { calculatedAt: 'ASC', id: 'ASC' },
      }),
      this.snapshots.findOne({
        where: { projectId },
        order: { calculatedAt: 'DESC', id: 'DESC' },
      }),
      this.reporting.quality(projectId),
      this.settings.findOne({ where: { projectId } }),
    ]);
    if (rows.length > 2000)
      throw new BadRequestException(
        'Too many calculations in this period. Select a shorter period.',
      );
    const points = rows.map(savedSnapshot);
    const present = new Set(points.map((p) => p.calculatedAt.slice(0, 10)));
    const missingDays: string[] = [];
    const start = new Date(period.from);
    start.setUTCHours(0, 0, 0, 0);
    for (
      let day = start.getTime();
      day < new Date(period.to).getTime();
      day += 86400000
    ) {
      const date = new Date(day).toISOString().slice(0, 10);
      if (!present.has(date)) missingDays.push(date);
    }
    return {
      period,
      points,
      latest: points[points.length - 1] ?? null,
      latestOverall: newest ? savedSnapshot(newest) : null,
      metadata: {
        retentionDays: 396,
        oldestRetainedAt: oldest?.calculatedAt.toISOString() ?? null,
        newestRetainedAt: newest?.calculatedAt.toISOString() ?? null,
        partialHistory:
          new Date(period.from).getTime() < Date.now() - 396 * 86400000,
        missingDays,
      },
      current: {
        availability: current.availability,
        selectedRunCount: current.selectedRunCount,
        calculatedAt: current.calculatedAt,
        selectionsChangedAt: settings?.updatedAt.toISOString() ?? null,
      },
    };
  }
  async latestInPeriod(projectId: number, period: CalculationBounds) {
    return (await this.history(projectId, period)).latest;
  }
  private async requireSnapshot(projectId: number, snapshotId: number) {
    const snapshot = await this.snapshots.findOne({
      where: { id: snapshotId, projectId },
    });
    if (!snapshot)
      throw new NotFoundException('Calculation snapshot is unavailable or expired');
    return snapshot;
  }
  private reconcile(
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
  async runSummaries(projectId: number, snapshotId: number): Promise<ErrorRateRuns> {
    const snapshot = await this.requireSnapshot(projectId, snapshotId);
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
      evidence: this.reconcile(snapshot, {
        executedCount: runs.reduce((sum, run) => sum + run.executedCount, 0),
        failedCount: runs.reduce((sum, run) => sum + run.failedCount, 0),
        errorCount: runs.reduce((sum, run) => sum + run.errorCount, 0),
        contributingRunCount: runs.length,
      }),
    };
  }
  async contributors(
    projectId: number,
    snapshotId: number,
    page = 1,
    limit = 20,
    testRunId?: number,
  ): Promise<ErrorRateContributors> {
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
    const snapshot = await this.requireSnapshot(projectId, snapshotId);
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
      evidence: this.reconcile(snapshot, evidence),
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
