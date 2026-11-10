import type { PaginatedResponse, TestCaseAutomationCoverage } from './index';
import type { TestCaseFilterValue } from './test-case-filter';

export type ReviewQueue = 'stale' | 'multiple-measured-runs';

export interface ReviewQuery extends Partial<Omit<TestCaseFilterValue, 'coverage'>> {
  page?: number;
  limit?: number;
  automationTestCoverage?: string[];
}

export interface ReviewRun {
  id: number;
  name: string;
  branch: string | null;
  executionMode: 'manual' | 'automated';
  /** Null means all configured outline rows, otherwise zero-based row indexes. */
  outlineRowIndexes: number[] | null;
}

export interface ReviewCase {
  id: number;
  refId: string | null;
  title: string;
  automationTestCoverage: TestCaseAutomationCoverage;
  runCount: number;
  runs: ReviewRun[];
}

export interface ReviewCaseResponse extends PaginatedResponse<ReviewCase> {
  run?: { id: number; name: string; executionMode: 'manual' | 'automated' };
  measuredRunCount?: number;
}

export interface ReviewPromotionResult {
  id: number;
  status: 'success' | 'skipped' | 'failed';
  reason?: string;
}

export interface ReviewPromotionResponse {
  results: ReviewPromotionResult[];
}

export interface ReviewInvalidGherkinCase {
  id: number;
  refId: string | null;
  title: string;
  reason: string;
}

export interface ReviewInvalidGherkinResponse extends PaginatedResponse<ReviewInvalidGherkinCase> {
  run: { id: number; name: string; executionMode: 'manual' | 'automated' };
}
