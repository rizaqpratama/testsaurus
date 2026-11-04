import { TestCoverageCounts } from '@testsaurus/shared';
import { summarizeCoverage as summarize } from '../domain/coverage-summary';

/** The canonical catalog coverage definition for plain already-aggregated counts. */
export function summarizeCoverage(rows: Array<{ category: string | null; count: string | number }>): {
  categoryCounts: TestCoverageCounts; eligibleCount: number; autoCount: number; coveragePercent: string | null;
  availability: 'ready' | 'no_eligible_cases'; complete: boolean;
} { return summarize(rows); }
