/** Native Allure evidence is independent of mutable test case definitions. */
export type AllureOutcome = 'passed' | 'failed' | 'broken' | 'skipped' | 'unknown';
export type TestRunReportStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'unavailable';
export interface ReportParameter { name: string; value: string; mode?: 'default' | 'masked'; excluded?: boolean }
export interface ReportLabel { name: string; value: string }
export interface ReportAttachment {
  id: string; name: string; mimeType: string; size: number | null; available: boolean;
}
export interface ReportStep {
  id: string; name: string; status: AllureOutcome; start: number | null; stop: number | null;
  durationMs: number | null; message?: string; trace?: string;
  parameters: ReportParameter[]; attachments: ReportAttachment[]; steps: ReportStep[];
}
export interface ReportFixture { id: string; name: string; before: ReportStep[]; after: ReportStep[] }
export interface ReportScenarioSummary {
  id: string; name: string; fullName: string | null; uuid: string | null; historyId: string | null;
  bundle: string; status: AllureOutcome; durationMs: number | null; start: number | null; stop: number | null;
  suite: string[]; tags: string[]; parameters: ReportParameter[];
  mapping: 'matched' | 'unmatched' | 'ambiguous'; testCaseId: number | null; tcRefId: string | null;
  attemptCount: number; flaky: boolean; muted: boolean;
}
export interface ReportScenarioDetail extends ReportScenarioSummary {
  description: string | null; labels: ReportLabel[]; links: { name: string; url: string; type?: string }[];
  message: string | null; trace: string | null; steps: ReportStep[]; fixtures: ReportFixture[];
  attachments: ReportAttachment[]; attempts: ReportScenarioAttempt[]; diagnostics: string[];
}
export interface ReportScenarioAttempt extends ReportScenarioSummary {
  message?: string | null; trace?: string | null; steps?: ReportStep[];
  fixtures?: ReportFixture[]; attachments?: ReportAttachment[];
}
export interface TestRunReportOverview {
  projectId: number; runId: number; runName: string; executionId: number; build: number;
  status: TestRunReportStatus; reason: string | null; generation: string | null;
  previousGeneration: string | null; sourceRevision: string | null; generationVersion: number;
  workflowName: string | null; branch: string | null; commit: string | null; githubWorkflowUrl: string | null;
  startedAt: string | null; finishedAt: string | null;
  summary: { total: number; attempts: number; muted: number; byOutcome: Record<AllureOutcome, number>; durationMs: number | null; scenarioDurationMs: number | null };
  progress: { completed: number; total: number } | null;
  suites: string[]; tags: string[]; diagnostics: string[]; canRegenerate: boolean;
}
export interface ReportScenarioFilters {
  build: number; generation: string; q?: string; outcome?: AllureOutcome[];
  suite?: string; tags?: string[]; sort?: 'name' | 'outcome' | 'duration'; page?: number; limit?: number;
}
export interface ReportScenarioPage {
  items: ReportScenarioSummary[]; total: number; filtered: number; page: number; limit: number; pages: number;
}
export interface RegenerateTestRunReport { build: number; generation?: string }
