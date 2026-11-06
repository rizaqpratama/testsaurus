import type { TestRunIngestDiagnostics } from '@testsaurus/shared';

export type RunExecutionSummary = {
  total: number;
  executed: number;
  byExecutionStatus: Record<string, number>;
};

export type RunIngestNotificationContext = {
  projectId: number;
  testRunId: number;
  testRunName: string;
  executionId: number;
  executionIndex: number;
  executionStatus: 'completed' | 'failed';
  branch: string | null;
  githubWorkflowUrl: string | null;
  summary: RunExecutionSummary;
  unmatchedTitleCount: number;
  ingestDiagnostics?: TestRunIngestDiagnostics;
  attempt?: { number: number; selectedCount: number; passedCount: number; githubWorkflowUrl?: string | null };
  rerunNumber: number;
  durationMs: number | null;
};

/** Tells the team about finished executions. Google Chat is the only implementation today. */
export interface RunNotifier {
  sendIngestNotification(webhookUrl: string, context: RunIngestNotificationContext): Promise<void>;
  sendTestNotification(webhookUrl: string, testRunName: string): Promise<void>;
}

export const RUN_NOTIFIER = Symbol('RUN_NOTIFIER');
