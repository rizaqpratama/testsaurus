export type AutomationRepairSourceMode = 'latest_branch' | 'execution_commit';
export type AutomationRepairPublicationStatus = 'off' | 'pending' | 'publishing' | 'published' | 'failed';

export interface AutomationRepairSettings {
  projectId: number;
  repositories: string[];
  baseBranch: string;
  sourceMode: AutomationRepairSourceMode;
  autoPublishDraft: boolean;
  publisherTokenConfigured: boolean;
  encryptionReady: boolean;
  workerOnline: boolean;
  workerLastSeenAt: string | null;
}

export type AutomationRepairJobStatus =
  | 'queued'
  | 'running'
  | 'patch_ready'
  | 'needs_human'
  | 'failed'
  | 'cancelled';

export type AutomationRepairPhase =
  | 'queued'
  | 'preparing'
  | 'investigating'
  | 'proposing_patch'
  | 'finished';

export interface AutomationRepairFailureSnapshot {
  itemId: number;
  refId: string;
  title: string;
  outlineIndex: number | null;
  steps: unknown;
  background: string | null;
  tags: unknown;
  errorLog: string | null;
  errorStack: string | null;
  stepStatuses: unknown;
  attachments: unknown;
}

export interface AutomationRepairResult {
  report: string;
  validation: 'not_run';
  changedPaths: string[];
  proposedClassification?: AutomationRepairClassification;
}

export type AutomationRepairClassification =
  | 'automation_defect'
  | 'suspected_application_bug'
  | 'environment_or_data'
  | 'not_reproduced'
  | 'unknown';

export interface AutomationRepairAttemptRuntimeMetadata {
  codexVersion?: string | null;
  nodeVersion?: string | null;
  gitVersion?: string | null;
  runtimeImage?: string | null;
}

export type AutomationRepairAttemptResult = AutomationRepairResult;

export interface AutomationRepairAttemptView {
  id: number;
  jobId: number;
  attemptNumber: number;
  workerId: string | null;
  startedAt: string | Date | null;
  finishedAt: string | Date | null;
  status: AutomationRepairJobStatus;
  phase: AutomationRepairPhase;
  sourceCommit: string | null;
  runtimeMetadata: AutomationRepairAttemptRuntimeMetadata | null;
  sessionId: string | null;
  diagnosis: string | null;
  patchDiff: string | null;
  result: AutomationRepairAttemptResult | null;
}

export interface AutomationRepairEvent {
  id: number;
  phase: AutomationRepairPhase;
  message: string;
  createdAt: string | Date;
}

/** Public job shape returned by the automation-repair API. */
export interface AutomationRepairJobView {
  id: number;
  projectId: number;
  testRunId: number;
  executionId: number;
  sourceCommit: string | null;
  sourceBranch: string | null;
  sourceMode?: AutomationRepairSourceMode;
  executionCommit?: string | null;
  publicationStatus?: AutomationRepairPublicationStatus;
  publicationError?: string | null;
  pullRequestUrl?: string | null;
  repositoryOwner: string;
  repositoryName: string;
  status: AutomationRepairJobStatus;
  phase: AutomationRepairPhase;
  statusMessage: string | null;
  attemptCount: number;
  diagnosis: string | null;
  patchDiff?: string | null;
  result: AutomationRepairResult | null;
  attempts?: AutomationRepairAttemptView[];
  errorMessage: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  finishedAt: string | Date | null;
  events?: AutomationRepairEvent[];
}
