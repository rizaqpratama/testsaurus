'use client';

import type { TestRunExecution, TestRunIngestHistoryEntry } from '@/types';

/** Labels match GitHub run attempt (1 = first run, 2+ = re-run with same number). */
function runAttemptLabel(entry: TestRunIngestHistoryEntry, index: number): string {
  const attempt = entry.githubRunAttempt;
  if (attempt != null) {
    return attempt <= 1 ? 'First run' : `Re-run #${attempt}`;
  }
  return index === 0 ? 'First run' : `Re-run #${index + 1}`;
}

export function BuildAttemptHistory({
  execution,
}: {
  runId: number;
  execution: TestRunExecution;
  onFinish?: () => void;
}) {
  const history = execution.ingestHistory ?? [];
  if (!history.length) return null;

  return (
    <section aria-label="Workflow run attempts" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">Workflow run attempts</h3>
      <p className="text-xs text-[var(--muted-foreground)]">
        When GitHub automation posted results for this build. Re-run numbers match GitHub workflow run attempt (2, 3, …).
      </p>
      {history.map((entry, index) => (
        <details key={entry.id}>
          <summary className="cursor-pointer text-sm">
            {runAttemptLabel(entry, index)}
            {' — '}
            {new Date(entry.createdAt).toLocaleString()}
          </summary>
          <div className="mt-2 flex flex-col gap-1 text-sm text-[var(--muted-foreground)]">
            {entry.githubRunId && <p>Run ID: {entry.githubRunId}</p>}
            {entry.sourceDigest && <p className="font-mono text-xs break-all">Digest: {entry.sourceDigest}</p>}
          </div>
        </details>
      ))}
    </section>
  );
}
