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
} from '@testsaurus/shared';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from './project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationFailureRateSnapshotSource as Source } from './project-automation-failure-rate-source.entity';
import { ProjectAutomationReportingSettings } from './project-automation-reporting-settings.entity';
import { AutomationReportingService } from './automation-reporting.service';
import { TestRun } from '../test-runs/test-run.entity';
import { TestRunExecution } from '../test-runs/test-run-execution.entity';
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
  async contributors(
    projectId: number,
    snapshotId: number,
    page = 1,
    limit = 20,
  ): Promise<ErrorRateContributors> {
    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new BadRequestException('Invalid contributor pagination');
    const snapshot = await this.snapshots.findOne({
      where: { id: snapshotId, projectId },
    });
    if (!snapshot)
      throw new NotFoundException(
        'Calculation snapshot is unavailable or expired',
      );
    const [rows, total] = await this.sources.findAndCount({
      where: { snapshotId },
      order: { testRunId: 'ASC', executionIndex: 'DESC', id: 'ASC' },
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
      evidence: {
        ...evidence,
        complete:
          evidence.executedCount === snapshot.executedCount &&
          evidence.failedCount === snapshot.failedCount &&
          evidence.errorCount === snapshot.errorCount &&
          evidence.contributingRunCount === snapshot.contributingRunCount,
      },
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
