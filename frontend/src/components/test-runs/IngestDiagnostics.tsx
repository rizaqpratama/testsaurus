'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import type { TestRunIngestDiagnostics, TestRunItem } from '@/types';
import { AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import Button from '@/components/ui/Button';
import { Separator } from '@/components/ui/Separator';
import { baseReportedRef, buildIngestDriftIssues, DRIFT_GUIDANCE } from '@/lib/ingest-diagnostics';

type SelectedItem = Pick<TestRunItem, 'tcRefId' | 'testCaseId'>;

interface Props {
  diagnostics?: TestRunIngestDiagnostics | null;
  projectId?: number;
  testRunId?: number;
  items?: readonly SelectedItem[];
}

function ReferenceList({
  label,
  refs,
  items,
  projectId,
}: {
  label: string;
  refs: string[];
  items: readonly SelectedItem[];
  projectId?: number;
}) {
  if (!refs.length) return null;
  const references = (
    <ul className="flex flex-wrap gap-x-3 gap-y-1">
      {refs.map((ref) => {
        const base = baseReportedRef(ref);
        const caseIds = new Set(
          items.filter((item) => item.tcRefId && baseReportedRef(item.tcRefId) === base).map((item) => item.testCaseId),
        );
        const caseId = caseIds.size === 1 ? [...caseIds][0] : null;
        return (
          <li key={ref} className="min-w-0 break-all font-mono text-xs">
            {projectId && caseId ? (
              <Link
                href={`/projects/${projectId}/test-cases/${caseId}`}
                prefetch={false}
                className="text-[var(--primary)] underline underline-offset-2"
                aria-label={`Open ${ref} test case`}
              >
                {ref}
              </Link>
            ) : (
              <span>{ref}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="flex flex-col gap-1">
      {refs.length > 6 ? (
        <details>
          <summary className="cursor-pointer text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ring)]">
            {label} ({refs.length})
          </summary>
          <div className="mt-2">{references}</div>
        </details>
      ) : (
        <>
          <span className="text-xs font-medium">{label}</span>
          {references}
        </>
      )}
    </div>
  );
}

export default function IngestDiagnostics({ diagnostics, projectId, testRunId, items = [] }: Props) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const driftedRefs = diagnostics?.driftedRefs ?? [];
  const unattributedResults = diagnostics?.unattributedResults ?? [];
  if (!driftedRefs.length && !unattributedResults.length) return null;
  const issues = buildIngestDriftIssues({ driftedRefs, unattributedResults });
  const failures = unattributedResults.filter(
    (result) => result.status === 'failed' || result.status === 'error',
  ).length;
  const hasUnresolvedIssues = issues.some((issue) => issue.kind !== 'attributed');
  return (
    <section
      aria-label="Report review"
      className="min-w-0 rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)]"
    >
      <div className="flex flex-col items-start gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <Alert className="min-w-0 grid-cols-[auto_1fr] gap-x-3 border-0 p-0 [&>svg]:row-span-2 [&>svg]:size-4">
          <AlertTriangle aria-hidden="true" style={{ color: hasUnresolvedIssues ? 'var(--destructive)' : undefined }} />
          <AlertTitle className="col-start-2">{hasUnresolvedIssues ? 'Results may be incomplete' : 'Test definitions differ'}</AlertTitle>
          <AlertDescription className="col-start-2">
            {unattributedResults.length
              ? `${unattributedResults.length} report ${unattributedResults.length === 1 ? 'entry couldn’t' : 'entries couldn’t'} be matched.`
              : hasUnresolvedIssues
                ? 'Some selected tests need a reporting check.'
                : 'Reported outcomes were kept. Review the test definitions.'}
          </AlertDescription>
        </Alert>
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Hide issues' : `View ${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`}
          {expanded ? (
            <ChevronUp data-icon="inline-end" aria-hidden="true" />
          ) : (
            <ChevronDown data-icon="inline-end" aria-hidden="true" />
          )}
        </Button>
      </div>

      <div id={panelId} hidden={!expanded} className="px-4 pb-4">
        {expanded && (
          <>
            <Separator className="h-px w-full" />
            <ol className="flex flex-col">
              {issues.map((issue) => {
                const guidance = DRIFT_GUIDANCE[issue.kind];
                const bases = new Set(issue.refs.map(baseReportedRef));
                const selectedRefs = [
                  ...new Set(
                    items.flatMap((item) =>
                      item.tcRefId && bases.has(baseReportedRef(item.tcRefId)) ? [item.tcRefId] : [],
                    ),
                  ),
                ];
                return (
                  <li key={issue.kind} className="min-w-0">
                    <div className="grid min-w-0 gap-3 py-4 md:grid-cols-2 md:gap-6">
                      <div className="flex min-w-0 flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className="text-sm font-semibold text-[var(--foreground)]">{guidance.title}</h3>
                          {issue.resultCount > 0 && (
                            <span className="text-xs tabular-nums text-[var(--muted-foreground)]">
                              {issue.resultCount} {issue.resultCount === 1 ? 'entry' : 'entries'}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-[var(--muted-foreground)]">{guidance.explanation}</p>
                      </div>
                      <div className="flex min-w-0 flex-col gap-2">
                        <p className="text-sm text-[var(--foreground)]">{guidance.nextStep}</p>
                        <ReferenceList
                          label="Reported test IDs"
                          refs={issue.refs}
                          items={items}
                          projectId={projectId}
                        />
                        {issue.titles.length > 0 && (
                          <details className="text-xs text-[var(--muted-foreground)]">
                            <summary className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ring)]">
                              Affected scenarios ({issue.titles.length})
                            </summary>
                            <div className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words">
                              {issue.titles.join('\n')}
                            </div>
                          </details>
                        )}
                        {['index_mismatch', 'attributed', 'attempt_selection_mismatch'].includes(issue.kind) && (
                          <ReferenceList
                            label={issue.kind === 'attributed' ? 'Matched in this build' : 'Selected in this build'}
                            refs={issue.kind === 'attributed' ? issue.matchedRefs : selectedRefs}
                            items={items}
                            projectId={projectId}
                          />
                        )}
                      </div>
                    </div>
                    <Separator className="h-px w-full" />
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-xs text-[var(--muted-foreground)]">
              {unattributedResults.length ? 'Unmatched entries are kept for review. ' : 'Reported outcomes are kept. '}
              Verify reporting changes in a new build.
              {projectId && testRunId && (
                <>
                  {' '}
                  <Link
                    href={`/projects/${projectId}/test-runs/${testRunId}/settings`}
                    className="text-[var(--primary)] underline underline-offset-2"
                  >
                    Review next build settings
                  </Link>
                </>
              )}
            </p>

            <details className="mt-4 text-xs text-[var(--muted-foreground)]">
              <summary className="cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ring)]">
                Details for automation maintainers
              </summary>
              <div className="mt-3 flex flex-col gap-3">
                {unattributedResults.length > 0 && (
                  <p>
                    {failures} of {unattributedResults.length} unmatched report entries failed or errored. These are
                    report entries, not additional selected test cases.
                  </p>
                )}
                {issues.map((issue) => (
                  <p key={issue.kind}>
                    <span className="font-medium text-[var(--foreground)]">{DRIFT_GUIDANCE[issue.kind].title}: </span>
                    {DRIFT_GUIDANCE[issue.kind].action}
                  </p>
                ))}
                <pre
                  className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs"
                  aria-label="Raw report diagnostics"
                >
                  {[
                    ...driftedRefs,
                    ...unattributedResults.map(
                      (result) =>
                        `${result.tcRefId ?? result.title ?? 'Unidentified result'}: ${result.status} (${result.reason})`,
                    ),
                  ].join('\n')}
                </pre>
              </div>
            </details>
          </>
        )}
      </div>
    </section>
  );
}
