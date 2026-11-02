/** Scenario result statuses shared with the Results tab. */
export type AllureReportOutcome = 'passed' | 'failed' | 'skipped' | 'error';

/** Allure broken is a failure; unknown and anything else is an error. */
export function toReportOutcome(status: string | undefined | null): AllureReportOutcome {
  switch ((status ?? '').toLowerCase()) {
    case 'passed':
      return 'passed';
    case 'failed':
    case 'broken':
      return 'failed';
    case 'skipped':
      return 'skipped';
    default:
      return 'error';
  }
}

export type TestRunReportGenerationStatus =
  | 'queued'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'unavailable'
  | 'superseded';

export type TestRunReportScenarioMappingState = 'matched' | 'unmatched' | 'ambiguous';

export type TestRunReportTreeView = 'suites' | 'behaviors' | 'packages';

export interface TestRunReportStatusCounts {
  passed: number;
  failed: number;
  skipped: number;
  error: number;
  total: number;
}

export interface TestRunReportOverviewGroup {
  name: string;
  counts: TestRunReportStatusCounts;
}

export interface TestRunReportOverview {
  status: TestRunReportGenerationStatus;
  generationId: string | null;
  revision: number | null;
  diagnostic: string | null;
  summary: TestRunReportStatusCounts;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
  execution: {
    executionIndex: number;
    executionId: number;
    workflowName: string | null;
    branch: string | null;
    commit: string | null;
    trigger: string;
  };
  environment: Record<string, string> | null;
  executor: Record<string, unknown> | null;
  suites: TestRunReportOverviewGroup[];
  behaviors: TestRunReportOverviewGroup[];
}

export interface TestRunReportTreeNode {
  id: string;
  kind: 'group' | 'scenario';
  name: string;
  path: string[];
  outcome?: AllureReportOutcome;
  durationMs?: number | null;
  scenarioUuid?: string;
  mappingState?: TestRunReportScenarioMappingState;
  testRunItemId?: number | null;
  counts?: TestRunReportStatusCounts;
  children?: TestRunReportTreeNode[];
}

export interface TestRunReportTreeResponse {
  status: TestRunReportGenerationStatus;
  view: TestRunReportTreeView;
  total: number;
  filtered: number;
  offset: number;
  limit: number;
  /** Counts for the current search and tag, before the outcome filter. */
  counts: TestRunReportStatusCounts;
  nodes: TestRunReportTreeNode[];
}

export interface TestRunReportParameter {
  name: string;
  value?: string;
  mode?: string;
  excluded?: boolean;
}

export interface TestRunReportAttachmentRef {
  id: string;
  name: string;
  mediaType: string;
  size: number | null;
  previewable: boolean;
}

export interface TestRunReportStep {
  name: string;
  status: AllureReportOutcome | string;
  start?: number;
  stop?: number;
  message?: string | null;
  trace?: string | null;
  parameters?: TestRunReportParameter[];
  attachments?: TestRunReportAttachmentRef[];
  steps?: TestRunReportStep[];
}

export interface TestRunReportScenarioAttempt {
  uuid: string;
  outcome: AllureReportOutcome;
  start: number | null;
  stop: number | null;
}

export interface TestRunReportScenarioDetail {
  status: TestRunReportGenerationStatus;
  uuid: string;
  historyId: string | null;
  name: string;
  fullName: string | null;
  outcome: AllureReportOutcome;
  statusMessage: string | null;
  statusTrace: string | null;
  start: number | null;
  stop: number | null;
  durationMs: number | null;
  description: string | null;
  labels: { name: string; value: string }[];
  links: { name: string; url: string; type?: string }[];
  parameters: TestRunReportParameter[];
  steps: TestRunReportStep[];
  setup: TestRunReportStep[];
  teardown: TestRunReportStep[];
  attachments: TestRunReportAttachmentRef[];
  mappingState: TestRunReportScenarioMappingState;
  testRunItemId: number | null;
  testCaseId: number | null;
  attempts: TestRunReportScenarioAttempt[];
  flags: {
    muted?: boolean;
    flaky?: boolean;
    known?: boolean;
  };
}

export interface TestRunReportPollStatus {
  status: TestRunReportGenerationStatus;
  generationId: string | null;
  revision: number | null;
  diagnostic: string | null;
}
