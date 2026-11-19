export const GITHUB_BUILD_RECONCILE_JOB_TYPE = 'github-build-reconcile';
export const DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES = 5;

const RECONCILABLE_EXECUTION_STATUSES = ['pending', 'running', 'stopping'];

export function isGithubBuildReconcileJobType(jobType: string): boolean {
  return jobType === GITHUB_BUILD_RECONCILE_JOB_TYPE;
}

export function parseGithubBuildReconcilePayload(payload: unknown): { graceMinutes: number } {
  if (payload != null && (typeof payload !== 'object' || Array.isArray(payload))) {
    throw new Error('graceMinutes must be a positive whole number');
  }
  const raw = (payload as { graceMinutes?: unknown } | null)?.graceMinutes;
  const graceMinutes = raw === undefined ? DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES : raw;
  if (typeof graceMinutes !== 'number' || !Number.isSafeInteger(graceMinutes) || graceMinutes < 1
    || graceMinutes > 1440) {
    throw new Error('graceMinutes must be a whole number between 1 and 1440');
  }
  return { graceMinutes };
}

export function readGithubBuildReconcileGraceMinutes(payload: Record<string, unknown> | null | undefined): number {
  try {
    return parseGithubBuildReconcilePayload(payload).graceMinutes;
  } catch {
    return DEFAULT_GITHUB_BUILD_RECONCILE_GRACE_MINUTES;
  }
}

export type GithubBuildReconcileResult = {
  scanned: number;
  reconciled: number;
  skipped: number;
  graceMinutes: number;
};

export type GithubReconcileStatus = 'failed' | 'timed_out' | 'cancelled';

/** Pure decision: what a finished GitHub run means for an execution with no ingest. */
export function decideGithubCompletionStatus(input: {
  /** Current execution status. */
  executionStatus: string;
  /** GitHub run `status`. */
  githubStatus: string;
  conclusion: string | null;
  /** GitHub run `updated_at`, approximately the completion time. */
  githubUpdatedAt: Date | null;
  now: Date;
  graceMinutes: number;
}): GithubReconcileStatus | null {
  // `ingesting` is deliberately excluded: an ingest is in progress and owns the outcome.
  if (!RECONCILABLE_EXECUTION_STATUSES.includes(input.executionStatus)) return null;
  if (input.githubStatus !== 'completed') return null;
  if (!input.githubUpdatedAt) return null;
  if (input.now.getTime() - input.githubUpdatedAt.getTime() < input.graceMinutes * 60_000) return null;
  if (input.conclusion === 'cancelled') return 'cancelled';
  if (input.conclusion === 'timed_out') return 'timed_out';
  return 'failed';
}
