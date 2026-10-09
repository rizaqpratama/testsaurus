import { TEST_COVERAGE_CATEGORIES, type TestCoverageCounts } from '@testsaurus/shared';
import type { Repository } from 'typeorm';
import type { TestCase } from '../test-cases/test-case.entity';

/** Shared source population for live overview statistics and daily snapshots. */
export function eligibleCoverageQuery(repo: Repository<TestCase>, projectId: number) {
  return repo.createQueryBuilder('tc')
    .select('tc.automationTestCoverage', 'category')
    .addSelect('COUNT(tc.id)', 'count')
    .where('tc.projectId = :projectId', { projectId })
    .andWhere('tc.status = :status', { status: 'active' })
    .andWhere('tc.isEmbedded = false')
    .groupBy('tc.automationTestCoverage');
}

export function summarizeCoverage(rows: Array<{ category: string | null; count: string | number }>) {
  const categoryCounts = Object.fromEntries(
    TEST_COVERAGE_CATEGORIES.map((category) => [category, 0]),
  ) as TestCoverageCounts;
  for (const row of rows) {
    const category = (TEST_COVERAGE_CATEGORIES as readonly string[]).includes(row.category ?? '')
      ? (row.category as keyof TestCoverageCounts)
      : 'unknown';
    categoryCounts[category] += Number(row.count);
  }
  // Stale is non-automated, like manual; every eligible category stays in the total.
  const eligibleCount = Object.values(categoryCounts).reduce((a, b) => a + b, 0);
  const autoCount = categoryCounts.auto;
  return {
    categoryCounts,
    eligibleCount,
    autoCount,
    coveragePercent: eligibleCount ? ((autoCount / eligibleCount) * 100).toFixed(4) : null,
    availability: eligibleCount ? ('ready' as const) : ('no_eligible_cases' as const),
    complete: true,
  };
}
