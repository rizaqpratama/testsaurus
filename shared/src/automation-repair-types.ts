export type AutomationRepairSourceMode = 'latest_branch' | 'execution_commit';
export type AutomationRepairPublicationStatus = 'off' | 'pending' | 'publishing' | 'published' | 'failed';

export interface AutomationRepairSettings {
  projectId: number;
  repositories: string[];
  baseBranch: string;
  sourceMode: AutomationRepairSourceMode;
  autoQueueEnabled?: boolean;
  queueMode?: 'manual' | 'daily'; // Legacy settings, no longer used to schedule work.
  dailyTime?: string;
  timeZone?: string;
  nextScheduledAt?: string | null;
  lastScheduledAt?: string | null;
  scheduleError?: string | null;
  publishingConfigured: boolean;
  workerOnline: boolean;
  workerLastSeenAt: string | null;
}

export type AutomationRepairJobStatus =
  | 'queued'
  | 'running'
  | 'triaged'
  | 'patch_ready'
  | 'needs_human'
  | 'failed'
  | 'cancelled';

export type AutomationRepairPhase =
  | 'queued'
  | 'preparing'
  | 'triaging'
  | 'investigating'
  | 'proposing_patch'
  | 'finished';

export interface AutomationRepairFailureSnapshot {
  itemId: number;
  testCaseId?: number;
  legacyJobId?: number;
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

/** Provenance of a recorded token measurement and how much of the work it covers. */
export interface AutomationRepairUsageAccounting {
  /** Where the counters were read from; merged totals may lose a single source. */
  source?: 'cursor_terminal' | 'codex_session' | 'opencode_provider';
  /** Terminal counters are an accounting subset: coverage is partial or unknown, never invoice-complete. */
  coverage?: 'partial' | 'unknown';
}

/**
 * Cached input is a subset of input, not additional tokens. Inclusive input
 * covers fresh, cache-read, and cache-write tokens; cache-write tokens are
 * retained separately because no Composer cache-write rate is established.
 */
export interface AutomationRepairTokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Optional breakdowns; both are subsets of inclusive output. */
  reasoningTokens?: number;
  textOutputTokens?: number;
  /** Number of measured model requests, not tool invocations. */
  requestCount?: number;
  cacheWriteTokens?: number;
  model?: string;
  /** Aggregated batches reported differing or unknown models; no single rate can price the total. */
  modelUncertain?: boolean;
  reasoningEffort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra';
  maxContextTokens?: number;
  accounting?: AutomationRepairUsageAccounting;
}

/** An omitted phase was not run; null means its usage could not be captured. */
export interface AutomationRepairUsage {
  triage?: AutomationRepairTokenUsage | null;
  repair?: AutomationRepairTokenUsage | null;
}

export interface AutomationRepairSourceReference { path: string; line: number }

export interface AutomationRepairCaseView {
  investigationStatus?: 'selected' | 'excluded_by_limit';
  itemId: number;
  refId: string;
  title: string;
  outlineIndex: number | null;
  background: string | null;
  steps: unknown;
  errorLog: string | null;
  finding?: AutomationRepairTriage;
  preparation?: { status: 'prepared' | 'no_change' | 'blocked'; summary: string };
  historicalFinding?: boolean;
  historicalInvestigationId?: number;
  resultsPath?: string | null;
  artifacts: Array<{ id: number; name: string; mimeType: string; path: string | null }>;
}

export interface AutomationRepairResult {
  investigationCoverage?: {selected:number;reviewed:number;excluded:number;totalFailures:number;caseLimit?:number};
  changeSummary?: string;

  usage?: AutomationRepairUsage;
  report: string;
  validation: 'not_run';
  changedPaths: string[];
  proposedClassification?: AutomationRepairClassification;
  triage?: AutomationRepairTriage;
}

export type AutomationRepairClassification =
  | 'automation_defect'
  | 'suspected_application_bug'
  | 'environment_or_data'
  | 'not_reproduced'
  | 'unknown';

export interface AutomationRepairAttemptRuntimeMetadata {
  repairOptimizationVersion?: 1;
  requestedReasoningEffort?: 'low' | 'high' | 'max';
  triageMaxSteps?: number;
  patchMaxSteps?: number;
  harness?: 'opencode';
  opencodeVersion?: string;
  cursorProviderVersion?: string;
  primaryProvider?: 'cursor' | 'opencode' | 'deepseek';
  fallbackModel?: string | null;
  secondaryModel?: string | null;
  imagePrimaryModel?: string | null;
  primaryAvailable?: boolean;
  primarySupportsImages?: boolean;
  policyFingerprint?: string;
  executions?: AutomationRepairProviderExecution[];
  providerSelection?: Partial<Record<'triage' | 'repair','google' | 'deepseek' | 'opencode'>>;
  agentProvider?: 'cursor' | 'codex';
  cursorVersion?: string | null;
  requestedModel?: string | null;
  resolvedModel?: string | null;
  codexVersion?: string | null;
  nodeVersion?: string | null;
  gitVersion?: string | null;
  runtimeImage?: string | null;
}

/** A provider invocation, distinct from a leased worker attempt or a model step. */
export interface AutomationRepairProviderExecution {
  id: string;
  phase: 'triage' | 'repair';
  batch: number;
  sequence: number;
  provider: 'cursor' | 'google' | 'deepseek' | 'opencode';
  requestedModel: string;
  resolvedModel?: string;
  status: 'started' | 'completed' | 'failed' | 'interrupted';
  startedAt: string;
  finishedAt?: string;
  sessionId?: string;
  failureKind?: 'quota' | 'rate_limit' | 'transient' | 'auth' | 'model' | 'protocol' | 'cancelled' | 'unknown';
  usage: AutomationRepairTokenUsage | null;
  diagnostics?: AutomationRepairExecutionDiagnostics;
}

export interface AutomationRepairExecutionDiagnostics {
  requestCount: number;
  toolCount: number;
  promptCharacters: number;
  providerWaitMs: number;
  durationMs: number;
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
  result: AutomationRepairAttemptResult | null;
}

export interface AutomationRepairEvent {
  id: number;
  phase: AutomationRepairPhase;
  message: string;
  createdAt: string | Date;
}

/** Public job shape returned by the automation-repair API. */
export interface AutomationRepairCaseReservation {
  itemId: number;
  jobId: number;
}

export interface AutomationRepairJobView {
  /** QA has explicitly requested fix preparation and draft PR publication. */
  repairRequested?: boolean;
  protocolVersion?: number;
  trigger?: 'manual' | 'ingest';
  canonicalJobId?: number;
  historicalJobs?: Array<{ id: number; status: AutomationRepairJobStatus; diagnosis: string | null }>;
  caseCount?: number;
  caseOffset?: number;
  hasMoreCases?: boolean;
  progress?: ReturnType<typeof import('./automation-repair-build').repairBuildProgress>;
  queueOutcome?: { created: boolean; skippedCases: AutomationRepairCaseReservation[] };
  id: number;
  projectId: number;
  testRunId: number;
  executionId: number;
  sourceCommit: string | null;
  executionIndex?: number | null;
  publicationCommit?: string | null;
  cases?: AutomationRepairCaseView[];
  triage?: AutomationRepairTriage | null;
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
  recoveryCount?: number;
  diagnosis: string | null;
  result: AutomationRepairResult | null;
  attempts?: AutomationRepairAttemptView[];
  errorMessage: string | null;
  createdAt: string | Date;
  updatedAt: string | Date;
  finishedAt: string | Date | null;
  events?: AutomationRepairEvent[];
}

/** A recommendation based on recorded evidence; no scenario rerun is performed. */
export interface AutomationRepairTriage {
  headline?: string;
  summary?: string;
  sourceReferences?: AutomationRepairSourceReference[];
  baselineState?: 'defect_present' | 'already_fixed' | 'unknown';
  cause: 'automation_defect' | 'api_or_application' | 'environment' | 'test_data' | 'unknown';
  repeatability: 'suspected_intermittent' | 'consistent_failure' | 'unknown';
  action: 'retry' | 'repair' | 'investigate' | 'insufficient_evidence' | 'already_fixed';
  confidence: 'low' | 'medium' | 'high';
  reasoning: string;
  sessionId?: string | null;
  evidence: string[];
  limitations: string[];
}

export interface AutomationRepairEvidenceBundle {
  executionContext: { executionId: number; commit: string | null; repository: string | null; configurationVersion: number | null; planDigest: string | null } | null;
  history: Array<{
    executionId: number; refId: string; status: string; commit: string | null;
    repository: string | null; configurationVersion: number | null; planDigest: string | null;
    errorLog: string | null; errorStack: string | null; recordedAt: string;
  }>;
  attachments: Array<{ id: number; itemId: number; name: string; mimeType: string; content: string; fullContent?: string; encoding: 'utf8' | 'base64' }>;
  limitations: string[];
}
