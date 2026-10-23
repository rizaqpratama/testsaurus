import { TEST_COVERAGE_CATEGORIES, type TestCoverageCounts } from '@testsaurus/shared';
import type { Repository } from 'typeorm';
import type { TestCase } from '../test-cases/test-case.entity';

const ELIGIBLE_PRIORITIES = ['high', 'medium'] as const;
const ELIGIBLE_COVERAGE_CATEGORIES = ['auto', 'modified', 'stale', 'manual'] as const;

/** Shared source population for live overview statistics and daily snapshots. */
export function eligibleCoverageQuery(repo: Repository<TestCase>, projectId: number) {
  return repo.createQueryBuilder('tc')
    .select('tc.automationTestCoverage', 'category')
    .addSelect('COUNT(tc.id)', 'count')
    .where('tc.projectId = :projectId', { projectId })
    .andWhere('tc.status = :status', { status: 'active' })
    .andWhere('tc.isEmbedded = false')
    .andWhere('tc.priority IN (:...eligiblePriorities)', {
      eligiblePriorities: ELIGIBLE_PRIORITIES,
    })
    .andWhere('tc.automationTestCoverage IN (:...eligibleCategories)', {
      eligibleCategories: ELIGIBLE_COVERAGE_CATEGORIES,
    })
    .groupBy('tc.automationTestCoverage');
}

export function summarizeCoverage(rows: Array<{ category: string | null; count: string | number }>) {
  const categoryCounts = Object.fromEntries(
    TEST_COVERAGE_CATEGORIES.map((category) => [category, 0]),
  ) as TestCoverageCounts;
  for (const row of rows) {
    // Keep excluded categories zero even if a caller supplies unfiltered rows.
    if (!(ELIGIBLE_COVERAGE_CATEGORIES as readonly string[]).includes(row.category ?? '')) continue;
    categoryCounts[row.category as keyof TestCoverageCounts] += Number(row.count);
  }
  // Modified, stale and manual contribute only to the denominator.
  const eligibleCount = ELIGIBLE_COVERAGE_CATEGORIES.reduce(
    (total, category) => total + categoryCounts[category],
    0,
  );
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
