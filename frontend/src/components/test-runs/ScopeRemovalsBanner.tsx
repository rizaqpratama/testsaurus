'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { TestRunScopeRemoval } from '@testsaurus/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import Button from '@/components/ui/Button';
import { testCasesApi } from '@/lib/api/test-cases';

interface ScopeRemovalsBannerProps {
  projectId: number;
  removals: TestRunScopeRemoval[];
  emptyJobs: { id: string | null; name: string }[];
  /** Reload the configuration after a removal is re-added or dismissed. */
  onChanged: () => void;
}

/**
 * Repair state for scope lost to test case deletion. Past builds are untouched;
 * this only concerns what the next dispatch would run. A job with nothing left
 * is skipped at dispatch — it is never read as "run everything".
 */
export default function ScopeRemovalsBanner({ projectId, removals, emptyJobs, onChanged }: ScopeRemovalsBannerProps) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (!removals.length && !emptyJobs.length) return null;

  const resolve = async (removal: TestRunScopeRemoval, apply: boolean) => {
    setBusyId(removal.id);
    try {
      const res = await testCasesApi.resolveScope(projectId, [removal.id], apply);
      setError(null);
      // The row is consumed even when it no longer fits, so say why nothing changed.
      setNotice(res.data.skipped[0] ? `${removal.refId} could not be added back: ${res.data.skipped[0].reason}` : null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the run.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex flex-col gap-3" data-testid="scope-removals-banner">
      {removals.length > 0 && (
        <Alert>
          <AlertTitle>Test cases removed from this run</AlertTitle>
          <AlertDescription>
            <p>
              Deleting a test case removes it from upcoming builds. Past builds keep their results.
              {' '}Restored cases are only added back if you choose to.
            </p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {removals.map((removal) => (
                <li key={removal.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[var(--ink)]">{removal.refId}</span>
                  <span>{removal.title}</span>
                  <span className="text-[var(--muted-foreground)]">
                    {removal.jobName ? `job ${removal.jobName}` : removal.kind === 'outline_selection' ? 'outline rows' : 'next build'}
                    {' · '}
                    {removal.caseState === 'trashed' ? 'in Trash' : 'restored, not added back'}
                  </span>
                  {removal.caseState === 'restored' ? (
                    <span className="ml-auto flex gap-1.5">
                      <Button size="xs" variant="outline" disabled={busyId === removal.id} onClick={() => resolve(removal, true)}>
                        Add back
                      </Button>
                      <Button size="xs" variant="subtle" disabled={busyId === removal.id} onClick={() => resolve(removal, false)}>
                        Dismiss
                      </Button>
                    </span>
                  ) : (
                    <Link href={`/projects/${projectId}/trash`} className="ml-auto text-[var(--primary)] underline">
                      Open Trash
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {error && <p role="alert" className="mt-2 text-[var(--destructive)]">{error}</p>}
            {notice && <p role="status" className="mt-2 text-[var(--muted-foreground)]">{notice}</p>}
          </AlertDescription>
        </Alert>
      )}
      {emptyJobs.length > 0 && (
        <Alert variant="destructive" data-testid="empty-jobs-alert">
          <AlertTitle>{emptyJobs.length === 1 ? 'A job has' : `${emptyJobs.length} jobs have`} no test cases</AlertTitle>
          <AlertDescription>
            {emptyJobs.map((job) => job.name).join(', ')} will be skipped when dispatching. Assign test cases to
            {emptyJobs.length === 1 ? ' it' : ' them'} or remove the job.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
