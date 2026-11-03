export function notificationDurationMs(input: {
  startedAt: Date | null;
  finishedAt: Date | null;
  githubRunAttempt?: number | null;
  attemptStartedAt?: Date | null;
}): number | null {
  const { startedAt, finishedAt, githubRunAttempt, attemptStartedAt } = input;
  if (!finishedAt) return null;

  const attempt = githubRunAttempt ?? 1;
  const start = attempt > 1 ? attemptStartedAt : startedAt;
  if (!start) return null;

  const durationMs = finishedAt.getTime() - start.getTime();
  if (!Number.isFinite(durationMs) || durationMs < 0) return null;
  return durationMs;
}
