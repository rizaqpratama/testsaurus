import type { CalculationBounds } from './error-rate';

export const TEST_COVERAGE_DEFINITION_VERSION = 2;
export const TEST_COVERAGE_ELIGIBLE_CATEGORIES = ['auto', 'modified', 'stale', 'manual'] as const;
export const TEST_COVERAGE_CATEGORIES = [
  'auto',
  'manual',
  'modified',
  'stale',
  'skipped',
  'other',
  'unknown',
] as const;
export type TestCoverageCategory = (typeof TEST_COVERAGE_CATEGORIES)[number];
export type TestCoverageCounts = Record<TestCoverageCategory, number>;

export interface TestCoverageSnapshot {
  snapshotId: number;
  projectId: number;
  captureDate: string;
  calculatedAt: string;
  definitionVersion: number;
  source: 'test_cases';
  eligibleCount: number;
  autoCount: number;
  categoryCounts: TestCoverageCounts;
  coveragePercent: number | null;
  availability: 'ready' | 'no_eligible_cases';
  complete: boolean;
}

export interface TestCoverageHistory {
  period: CalculationBounds;
  points: TestCoverageSnapshot[];
  latest: TestCoverageSnapshot | null;
  metadata: {
    oldestCapturedAt: string | null;
    newestCapturedAt: string | null;
    missingDays: string[];
    partialHistory: boolean;
  };
}
