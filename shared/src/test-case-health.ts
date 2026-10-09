export const TEST_CASE_HEALTH_VERSION = 1;
export const TEST_CASE_HEALTH_DEFAULTS = { historyWindowSize: 10, recencyDays: 30 } as const;
export const TEST_CASE_HEALTH_LIMITS = { historyWindowSize: 50, recencyDays: 365, pageSize: 50 } as const;

export type TestCaseHealthState = 'healthy' | 'flaky' | 'failing' | 'unknown';
export type TestCaseHealthOutcome = 'passed' | 'failed' | 'error';
export interface TestCaseHealthConfig { historyWindowSize: number; recencyDays: number }
export interface TestCaseHealthEvidence {
  itemId: number;
  runId: number;
  runName: string;
  executionId: number;
  executionIndex: number;
  finishedAt: string;
  outcome: TestCaseHealthOutcome;
  externalUrl: string | null;
}
export interface TestCaseHealthScenario {
  key: string;
  testCaseId: number;
  tcRefId: string | null;
  sourceFingerprint: string;
  title: string;
  state: TestCaseHealthState;
  reason: 'observed' | 'never_run' | 'no_recent_results' | 'only_excluded_results' | 'identity_missing';
  passedCount: number;
  sampleCount: number;
  passRate: number | null;
  latestOutcome: TestCaseHealthOutcome | null;
  lastExecutionAt: string | null;
  excludedCount: number;
  evidence: TestCaseHealthEvidence[];
}
export interface TestCaseHealthSummary {
  definitionVersion: number;
  evaluatedAt: string;
  config: TestCaseHealthConfig;
  counts: Record<TestCaseHealthState, number>;
  totalScenarios: number;
}
export interface TestCaseHealthPage {
  summary: TestCaseHealthSummary;
  state: TestCaseHealthState;
  search: string;
  page: number;
  limit: number;
  total: number;
  scenarios: TestCaseHealthScenario[];
}
