'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { PaginatedResponse, ReviewCase, ReviewQueue, ReviewRun } from '@/types';
import { reviewApi } from '@/lib/api/review';
import { useAppStore } from '@/store';
import Button from '@/components/ui/Button';
import { Separator } from '@/components/ui/Separator';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import TestCaseRefTitle from '@/components/test-cases/TestCaseRefTitle';

function RunLinks({ projectId, runs }: { projectId: number; runs: ReviewRun[] }) {
  return <ul className="flex flex-col">{runs.map((run, index) => (
    <li key={run.id} className="flex flex-col">
      {index > 0 && <Separator className="h-px w-full" />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
        <Link className="min-w-40 flex-1 break-words text-[var(--foreground)] underline underline-offset-4" href={`/projects/${projectId}/test-runs/${run.id}`}>{run.name}</Link>
        <span className="text-xs text-[var(--muted-foreground)]">
          Branch: {run.branch ?? 'Not configured'}
          {run.outlineRowIndexes && ` · Outline rows: ${run.outlineRowIndexes.map((index) => index + 1).join(', ')}`}
        </span>
        <Link className="text-xs text-[var(--foreground)] underline underline-offset-4" href={`/projects/${projectId}/test-runs/${run.id}/settings`}>View run settings <span aria-hidden="true">→</span></Link>
      </div>
    </li>
  ))}</ul>;
}

function AffectedRuns({ projectId, queue, tc }: { projectId: number; queue: ReviewQueue; tc: ReviewCase }) {
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<PaginatedResponse<ReviewRun> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!showAll) return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    reviewApi.runs(projectId, queue, tc.id, page, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResponse(value); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load affected runs.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [showAll, projectId, queue, tc.id, page, retry]);

  return <div className="flex flex-col gap-3">
    {!showAll ? <>
      <RunLinks projectId={projectId} runs={tc.runs} />
      {tc.runCount > tc.runs.length && <div className="flex items-center gap-3">
        <span className="text-xs text-[var(--muted-foreground)]">Showing {tc.runs.length} of {tc.runCount} runs</span>
        <Button variant="outline" size="sm" onClick={() => setShowAll(true)}>Inspect all {tc.runCount} runs</Button>
      </div>}
    </> : loading ? <span role="status">Loading runs…</span> : error ? <Alert variant="destructive">
      <AlertTitle>Could not load runs</AlertTitle><AlertDescription>{error}</AlertDescription>
      <Button variant="outline" onClick={() => setRetry((value) => value + 1)}>Retry runs</Button>
    </Alert> : response && <>
      <RunLinks projectId={projectId} runs={response.data} />
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous runs</Button>
        <span className="text-xs">Page {page} of {Math.max(1, response.meta.pages)}</span>
        <Button variant="outline" size="sm" disabled={page >= response.meta.pages} onClick={() => setPage((value) => value + 1)}>Next runs</Button>
      </div>
    </>}
  </div>;
}

export default function ReviewCaseRow({ projectId, queue, tc, showRuns, editable, selected, busy, onSelect, onPromote }: {
  projectId: number;
  queue: ReviewQueue;
  tc: ReviewCase;
  showRuns: boolean;
  editable: boolean;
  selected: boolean;
  busy: boolean;
  onSelect: (checked: boolean) => void;
  onPromote: () => void;
}) {
  const openSplitView = useAppStore((state) => state.openSplitView);
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const reference = tc.refId || `#${tc.id}`;
  const runLabel = `${tc.runCount} ${queue === 'stale' ? 'automated' : 'measured'} ${tc.runCount === 1 ? 'run' : 'runs'}`;
  const columnCount = 2 + Number(showRuns) + (editable ? 2 : 0);

  return <>
    <tr className="border-t border-[var(--hairline)] align-top hover:bg-[var(--canvas-soft)]" data-testid="review-case-row">
      {editable && <td className="w-10 px-3 py-2">
        <input type="checkbox" aria-label={`Select ${tc.refId || tc.id}`} disabled={busy} checked={selected} onChange={(event) => onSelect(event.target.checked)} />
      </td>}
      <td className="px-3 py-2">
        <Link className="block min-w-0 text-sm text-[var(--foreground)] hover:underline" href={`/projects/${projectId}/test-cases/${tc.id}`} title={`${reference} — ${tc.title} · Open in Split View`}
          onClick={(event) => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            openSplitView(tc.id, projectId);
          }}>
          <TestCaseRefTitle
            reference={reference}
            title={tc.title}
            titleLines="full"
            showTooltip={false}
            referenceClassName="text-[var(--foreground)]"
            titleClassName="font-medium"
          />
        </Link>
      </td>
      <td className="w-28 px-3 py-2 text-sm text-[var(--muted-foreground)]">{tc.automationTestCoverage}</td>
      {showRuns && <td className="w-48 px-3 py-2">
        <Button variant="link-neutral" size="sm" aria-expanded={expanded} aria-controls={expanded ? detailsId : undefined}
          aria-label={`Inspect ${runLabel} for ${reference}`} disabled={tc.runCount === 0} onClick={() => setExpanded((value) => !value)}>
          {expanded ? <ChevronDown data-icon="inline-start" /> : <ChevronRight data-icon="inline-start" />}{runLabel}
        </Button>
      </td>}
      {editable && <td className="w-40 px-3 py-2 text-right"><Button variant="outline" size="sm" disabled={busy} onClick={onPromote}>Promote to Auto</Button></td>}
    </tr>
    {showRuns && expanded && <tr className="border-t border-[var(--hairline)] bg-[var(--canvas-soft)]">
      <td colSpan={columnCount} className="px-4 py-3"><div id={detailsId} role="region" aria-label={`Affected runs for ${reference}`}>
        <AffectedRuns projectId={projectId} queue={queue} tc={tc} />
      </div></td>
    </tr>}
  </>;
}
