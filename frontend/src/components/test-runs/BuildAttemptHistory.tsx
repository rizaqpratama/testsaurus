'use client';

import type { TestRunExecution } from '@/types';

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
    <section aria-label="GitHub ingest history" className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-[var(--foreground)]">GitHub attempt history</h3>
      {history.map((entry) => (
        <details key={entry.id}>
          <summary className="cursor-pointer text-sm">
            {entry.githubRunAttempt == null
              ? 'Ingest'
              : entry.githubRunAttempt === 1
                ? 'Initial GitHub attempt'
                : `GitHub rerun #${entry.githubRunAttempt - 1}`}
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
