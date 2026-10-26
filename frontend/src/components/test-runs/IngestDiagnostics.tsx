import Link from 'next/link';
import type { TestRunIngestDiagnostics, TestRunItem } from '@/types';
import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/Badge';
import { baseReportedRef, buildIngestDriftIssues, DRIFT_GUIDANCE } from '@/lib/ingest-diagnostics';

type SelectedItem = Pick<TestRunItem, 'tcRefId' | 'testCaseId'>;

interface Props {
  diagnostics?: TestRunIngestDiagnostics | null;
  projectId?: number;
  testRunId?: number;
  items?: readonly SelectedItem[];
}

function ReferenceList({ label, refs, items, projectId }: {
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
        const caseIds = new Set(items.filter((item) => item.tcRefId && baseReportedRef(item.tcRefId) === base).map((item) => item.testCaseId));
        const caseId = caseIds.size === 1 ? [...caseIds][0] : null;
        return (
          <li key={ref} className="min-w-0 break-all font-mono text-xs">
            {projectId && caseId ? (
              <Link href={`/projects/${projectId}/test-cases/${caseId}`} prefetch={false} className="text-[var(--primary)] underline underline-offset-2" aria-label={`Open ${ref} test case`}>
                {ref}
              </Link>
            ) : <span>{ref}</span>}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="flex flex-col gap-1">
      {refs.length > 6 ? (
        <details>
          <summary className="cursor-pointer text-xs font-medium">{label} ({refs.length})</summary>
          <div className="mt-2">{references}</div>
        </details>
      ) : <><span className="text-xs font-medium">{label}</span>{references}</>}
    </div>
  );
}

export default function IngestDiagnostics({ diagnostics, projectId, testRunId, items = [] }: Props) {
  const driftedRefs = diagnostics?.driftedRefs ?? [];
  const unattributedResults = diagnostics?.unattributedResults ?? [];
  if (!driftedRefs.length && !unattributedResults.length) return null;
  const issues = buildIngestDriftIssues({ driftedRefs, unattributedResults });
  const failures = unattributedResults.filter((result) => result.status === 'failed' || result.status === 'error').length;
  const attributed = issues.find((issue) => issue.kind === 'attributed');
  return (
    <section aria-label="Automation report drift" className="flex min-w-0 flex-col gap-2">
      <Alert variant={unattributedResults.length ? 'destructive' : 'default'}>
        <AlertTriangle aria-hidden="true" />
        <AlertTitle className="col-start-2">Automation report drift</AlertTitle>
        <AlertDescription className="col-start-2 flex flex-col gap-1">
          <div>{unattributedResults.length
            ? `${unattributedResults.length} reported ${unattributedResults.length === 1 ? 'result could' : 'results could'} not be matched to selected test cases. ${failures} failed or errored. These outcomes are preserved in the diagnostics.`
            : 'The report contains reference differences that need review.'}
          </div>
          {attributed && <div>{attributed.refs.length} {attributed.refs.length === 1 ? 'reference was' : 'references were'} matched despite different scenario definitions. Their reported outcomes were kept.</div>}
          <div>Review the action items below to resolve the differences.</div>
        </AlertDescription>
      </Alert>

      <details className="rounded-[var(--rounded-lg)] border border-[var(--hairline)] bg-[var(--card)] px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium text-[var(--foreground)]">
          Review {issues.length} action {issues.length === 1 ? 'item' : 'items'}
        </summary>
        <ol className="mt-4 flex flex-col gap-4">
          {issues.map((issue) => {
            const guidance = DRIFT_GUIDANCE[issue.kind];
            const bases = new Set(issue.refs.map(baseReportedRef));
            const selectedRefs = [...new Set(items.flatMap((item) => item.tcRefId && bases.has(baseReportedRef(item.tcRefId)) ? [item.tcRefId] : []))];
            return (
              <li key={issue.kind} className="flex min-w-0 flex-col gap-2 border-b border-[var(--hairline)] pb-4 last:border-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--foreground)]">{guidance.title}</h3>
                  {issue.resultCount > 0 && <Badge variant="outline">{issue.resultCount} reported {issue.resultCount === 1 ? 'result' : 'results'}</Badge>}
                  {issue.failureCount > 0 && <Badge variant="destructive">{issue.failureCount} failed or errored</Badge>}
                </div>
                <p className="text-sm text-[var(--muted-foreground)]">{guidance.explanation}</p>
                <p className="text-sm text-[var(--foreground)]"><span className="font-medium">What to do: </span>{guidance.action}</p>
                <ReferenceList label="Reported references" refs={issue.refs} items={items} projectId={projectId} />
                {issue.titles.length > 0 && <div className="text-xs text-[var(--muted-foreground)]">Reported scenarios: {issue.titles.join('; ')}</div>}
                {['index_mismatch', 'attributed', 'attempt_selection_mismatch'].includes(issue.kind) && (
                  <ReferenceList label={issue.kind === 'attributed' ? 'Matched in this build' : 'Selected in this build'} refs={issue.kind === 'attributed' ? issue.matchedRefs : selectedRefs} items={items} projectId={projectId} />
                )}
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-sm text-[var(--muted-foreground)]">
          Verify the correction in a new build after updating the automation or selection. This build keeps its original results and diagnostics.
          {projectId && testRunId && <>{' '}<Link href={`/projects/${projectId}/test-runs/${testRunId}/settings`} className="text-[var(--primary)] underline underline-offset-2">Review next build settings</Link></>}
        </p>
      </details>

      <details className="px-1 text-xs text-[var(--muted-foreground)]">
        <summary className="cursor-pointer">Technical details</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 break-words pl-4">
          {driftedRefs.map((ref, index) => <li key={`drift-${index}`}>{ref}</li>)}
          {unattributedResults.map((result, index) => (
            <li key={`result-${index}`}>{result.tcRefId ?? result.title ?? 'Unidentified result'}: {result.status} ({result.reason})</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
