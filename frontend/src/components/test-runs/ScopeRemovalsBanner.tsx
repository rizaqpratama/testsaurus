'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { TestRunScopeRemoval } from '@testsaurus/shared';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import Button from '@/components/ui/Button';
import { testCasesApi } from '@/lib/api/test-cases';

/** Rows shown before "Show all"; the list can otherwise grow with every deleted case. */
const VISIBLE_ROWS = 5;

interface ScopeRemovalsBannerProps {
  projectId: number;
  removals: TestRunScopeRemoval[];
  emptyJobs: { id: string | null; name: string }[];
  /** On a job page, limit to that job's removals and empty state. */
  jobName?: string;
  /** Reload the configuration after a removal is re-added or dismissed. */
  onChanged: () => void;
}

interface CaseGroup {
  testCaseId: number;
  refId: string;
  title: string;
  caseState: TestRunScopeRemoval['caseState'];
  places: string[];
  removalIds: number[];
}

function placeLabel(removal: TestRunScopeRemoval): string {
  if (removal.kind === 'layout_assignment') return removal.jobName ? `job ${removal.jobName}` : 'a job';
  if (removal.kind === 'outline_selection') return 'outline rows';
  return 'next build';
}

/** One entry per case, however many places (next build, jobs, outline rows) it was removed from. */
function groupByCase(removals: TestRunScopeRemoval[]): CaseGroup[] {
  const groups = new Map<number, CaseGroup>();
  for (const removal of removals) {
    const group = groups.get(removal.testCaseId) ?? {
      testCaseId: removal.testCaseId,
      refId: removal.refId,
      title: removal.title,
      caseState: removal.caseState,
      places: [],
      removalIds: [],
    };
    const place = placeLabel(removal);
    if (!group.places.includes(place)) group.places.push(place);
    group.removalIds.push(removal.id);
    groups.set(removal.testCaseId, group);
  }
  return [...groups.values()];
}

/**
 * Repair state for scope lost to test case deletion. Past builds are untouched;
 * this only concerns what the next dispatch would run. A job with nothing left
 * is skipped at dispatch — it is never read as "run everything".
 *
 * Cases still in Trash are informational and stay collapsed; cases that were
 * restored but not added back need a decision, so they get the prominent alert.
 */
export default function ScopeRemovalsBanner({ projectId, removals, emptyJobs, jobName, onChanged }: ScopeRemovalsBannerProps) {
  const [busyKey, setBusyKey] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAllRestored, setShowAllRestored] = useState(false);
  const [showAllTrashed, setShowAllTrashed] = useState(false);

  const { restored, trashed, jobsWithoutCases } = useMemo(() => {
    const relevant = jobName
      ? removals.filter((removal) => removal.kind !== 'layout_assignment' || removal.jobName === jobName)
      : removals;
    const groups = groupByCase(relevant);
    return {
      restored: groups.filter((group) => group.caseState === 'restored'),
      trashed: groups.filter((group) => group.caseState === 'trashed'),
      jobsWithoutCases: jobName ? emptyJobs.filter((job) => job.name === jobName) : emptyJobs,
    };
  }, [removals, emptyJobs, jobName]);

  if (!restored.length && !trashed.length && !jobsWithoutCases.length) return null;

  const resolve = async (group: CaseGroup, apply: boolean) => {
    setBusyKey(group.testCaseId);
    try {
      const res = await testCasesApi.resolveScope(projectId, group.removalIds, apply);
      setError(null);
      // Rows are consumed even when they no longer fit, so say why nothing changed.
      setNotice(res.data.skipped[0] ? `${group.refId} could not be fully added back: ${res.data.skipped[0].reason}` : null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the run.');
    } finally {
      setBusyKey(null);
    }
  };

  const restoredRows = showAllRestored ? restored : restored.slice(0, VISIBLE_ROWS);
  const trashedRows = showAllTrashed ? trashed : trashed.slice(0, VISIBLE_ROWS);

  return (
    <div className="flex flex-col gap-3" data-testid="scope-removals-banner">
      {restored.length > 0 && (
        <Alert data-testid="restored-removals">
          <AlertTitle>
            {restored.length} restored test case{restored.length === 1 ? ' is' : 's are'} not in upcoming builds
          </AlertTitle>
          <AlertDescription>
            <p>They were removed from this run when deleted. Add them back, or dismiss to leave them out.</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {restoredRows.map((group) => (
                <li key={group.testCaseId} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-[var(--ink)]">{group.refId}</span>
                  <span>{group.title}</span>
                  <span className="text-[var(--muted-foreground)]">{group.places.join(', ')}</span>
                  <span className="ml-auto flex gap-1.5">
                    <Button size="xs" variant="outline" disabled={busyKey === group.testCaseId} onClick={() => resolve(group, true)}>
                      Add back
                    </Button>
                    <Button size="xs" variant="subtle" disabled={busyKey === group.testCaseId} onClick={() => resolve(group, false)}>
                      Dismiss
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            {restored.length > VISIBLE_ROWS && (
              <button
                type="button"
                className="mt-2 text-[var(--primary)] underline"
                onClick={() => setShowAllRestored((value) => !value)}
              >
                {showAllRestored ? 'Show fewer' : `Show all ${restored.length}`}
              </button>
            )}
            {error && <p role="alert" className="mt-2 text-[var(--destructive)]">{error}</p>}
            {notice && <p role="status" className="mt-2 text-[var(--muted-foreground)]">{notice}</p>}
          </AlertDescription>
        </Alert>
      )}

      {trashed.length > 0 && (
        <details
          className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--surface-card)] px-3 py-2 text-sm"
          data-testid="trashed-removals"
        >
          <summary className="cursor-pointer text-[var(--body)]">
            {trashed.length} deleted test case{trashed.length === 1 ? ' was' : 's were'} removed from {jobName ? 'this job' : 'this run'} (in Trash)
          </summary>
          <p className="mt-2 text-[var(--muted-foreground)]">
            Past builds keep their results. If you restore a case, you can choose to add it back here.
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {trashedRows.map((group) => (
              <li key={group.testCaseId} className="flex flex-wrap gap-2">
                <span className="font-medium text-[var(--ink)]">{group.refId}</span>
                <span>{group.title}</span>
                <span className="text-[var(--muted-foreground)]">{group.places.join(', ')}</span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center gap-4">
            {trashed.length > VISIBLE_ROWS && (
              <button type="button" className="text-[var(--primary)] underline" onClick={() => setShowAllTrashed((value) => !value)}>
                {showAllTrashed ? 'Show fewer' : `Show all ${trashed.length}`}
              </button>
            )}
            <Link href={`/projects/${projectId}/trash`} className="text-[var(--primary)] underline">Open Trash</Link>
          </div>
        </details>
      )}

      {jobsWithoutCases.length > 0 && (
        <Alert variant="destructive" data-testid="empty-jobs-alert">
          <AlertTitle>{jobsWithoutCases.length === 1 ? 'A job has' : `${jobsWithoutCases.length} jobs have`} no test cases</AlertTitle>
          <AlertDescription>
            {jobsWithoutCases.map((job) => job.name).join(', ')} will be skipped when dispatching. Assign test cases to
            {jobsWithoutCases.length === 1 ? ' it' : ' them'} or remove the job.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
