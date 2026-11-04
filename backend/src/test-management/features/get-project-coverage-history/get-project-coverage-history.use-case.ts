import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { calculationBounds, CalculationBounds, TEST_COVERAGE_DEFINITION_VERSION, TestCoverageHistory, TestCoverageSnapshot } from '@testsaurus/shared';
import { Repository } from 'typeorm';
import { ProjectTestCoverageSnapshot as Snapshot } from '../../../coverage-reporting/project-test-coverage-snapshot.entity';

export function savedCoverage(row: Snapshot): TestCoverageSnapshot {
  return {
    snapshotId: row.id,
    projectId: row.projectId,
    captureDate: row.captureDate,
    calculatedAt: row.calculatedAt.toISOString(),
    definitionVersion: row.definitionVersion,
    source: row.source,
    eligibleCount: row.eligibleCount,
    autoCount: row.autoCount,
    categoryCounts: row.categoryCounts,
    coveragePercent:
      row.coveragePercent === null ? null : Number(row.coveragePercent),
    availability: row.availability,
    complete: row.complete,
  };
}

@Injectable()
export class GetProjectCoverageHistoryUseCase {
  constructor(@InjectRepository(Snapshot) private readonly snapshots: Repository<Snapshot>) {}

  async execute(input: { projectId: number; bounds: CalculationBounds; definitionVersion?: number }): Promise<TestCoverageHistory> {
    const { projectId, bounds: inputBounds, definitionVersion = TEST_COVERAGE_DEFINITION_VERSION } = input;
    let period: CalculationBounds;
    try {
      period = calculationBounds({ kind: 'custom', ...inputBounds });
    } catch (e) {
      throw new BadRequestException(e.message);
    }
    const [rows, oldest, newest] = await Promise.all([
      this.snapshots
        .createQueryBuilder('snapshot')
        .where('snapshot.projectId = :projectId', { projectId })
        .andWhere('snapshot.definitionVersion = :definitionVersion', {
          definitionVersion,
        })
        .andWhere(
          'snapshot.calculatedAt >= :from AND snapshot.calculatedAt < :to',
          {
            from: new Date(period.from),
            to: new Date(period.to),
          },
        )
        .orderBy('snapshot.calculatedAt', 'ASC')
        .addOrderBy('snapshot.id', 'ASC')
        .getMany(),
      this.snapshots.findOne({
        where: { projectId, definitionVersion },
        order: { calculatedAt: 'ASC', id: 'ASC' },
      }),
      this.snapshots.findOne({
        where: { projectId, definitionVersion },
        order: { calculatedAt: 'DESC', id: 'DESC' },
      }),
    ]);
    const points = rows.map(savedCoverage);
    const present = new Set(points.map((point) => point.captureDate));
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
      metadata: {
        oldestCapturedAt: oldest?.calculatedAt.toISOString() ?? null,
        newestCapturedAt: newest?.calculatedAt.toISOString() ?? null,
        missingDays,
        partialHistory: !!oldest && new Date(period.from) < oldest.calculatedAt,
      },
    };
  }
}
