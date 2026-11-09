import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { calculationBounds, type CalculationBounds, type ErrorRateHistory } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { AutomationFailureRateQuality } from '../../domain/automation-failure-rate-quality';
import { savedSnapshot } from '../../domain/automation-failure-rate-snapshots';
import { ProjectAutomationFailureRateSnapshot as Snapshot } from '../../domain/project-automation-failure-rate-snapshot.entity';
import { ProjectAutomationReportingSettings } from '../../domain/project-automation-reporting-settings.entity';

@Injectable()
export class GetAutomationFailureRateHistoryUseCase {
  constructor(
    @InjectRepository(Snapshot) private readonly snapshots: Repository<Snapshot>,
    @InjectRepository(ProjectAutomationReportingSettings) private readonly settings: Repository<ProjectAutomationReportingSettings>,
    private readonly quality: AutomationFailureRateQuality,
  ) {}

  async execute(input: { projectId: number; period: CalculationBounds }): Promise<ErrorRateHistory> {
    const { projectId } = input;
    let period: CalculationBounds;
    try {
      period = calculationBounds({ kind: 'custom', ...input.period });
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
      this.quality.quality(projectId),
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
}
