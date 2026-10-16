'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { TestRun, TestRunItem } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { testCasesApi } from '@/lib/api/test-cases';
import { usersApi } from '@/lib/api/users';
import type { ProjectMember } from '@/lib/api/users';
import { parseSteps } from '@/lib/gherkin';
import { orderedExecutableItems } from '@/lib/test-run-items';
import Spinner from '@/components/ui/Spinner';
import { ItemRow } from '@/components/test-runs/TestRunDetail';

function itemHref(projectId: number, runId: number, item: TestRunItem, buildQuery: string): string {
  const queryParts = [
    `item=${item.id}`,
    buildQuery ? buildQuery.replace(/^\?/, '') : '',
  ].filter(Boolean);
  const queryString = queryParts.length ? `?${queryParts.join('&')}` : '';
  return `/projects/${projectId}/test-runs/${runId}/test-cases/${item.testCaseId}${queryString}`;
}

export default function TestRunTestCaseExecutionPage() {
  const { projectId, runId, testCaseId } = useParams<{ projectId: string; runId: string; testCaseId: string }>();
  const searchParams = useSearchParams();
  const pid = Number(projectId);
  const rid = Number(runId);
  const currentParamId = Number(testCaseId);
  const itemParam = searchParams.get('item');
  const itemId = itemParam && Number.isFinite(Number(itemParam)) ? Number(itemParam) : null;
  const buildParam = searchParams.get('build');
  const buildIndex = buildParam && Number.isFinite(Number(buildParam)) ? Number(buildParam) : null;
  const buildQuery = buildIndex ? `?build=${buildIndex}` : '';
  const repairJob = searchParams.get('repairJob');
  const repairReturn = repairJob && /^[1-9]\d*$/.test(repairJob) ? `?view=repair-lab&repairJob=${repairJob}${buildIndex ? `&build=${buildIndex}` : ''}` : buildQuery;

  const [run, setRun] = useState<TestRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);

  useEffect(() => {
    const load = async () => {
      const res = await testRunsApi.get(rid);
      let next = res.data;
      if (buildIndex && next.currentExecution?.executionIndex !== buildIndex) {
        const list = await testRunsApi.listExecutions(rid, { index: buildIndex });
        const target = list.data[0];
        if (target) {
          const detail = await testRunsApi.getExecution(rid, target.id);
          next = { ...next, items: detail.data.items ?? [] };
        }
      }
      setRun(next);
    };
    load()
      .catch(() => setError('Test run not found.'))
      .finally(() => setLoading(false));
  }, [rid, buildIndex]);

  useEffect(() => {
    testCasesApi.listEmbedded(pid).then((r) => {
      setEmbeddedMap(new Map(r.data.map((es) => [es.title.toLowerCase(), parseSteps(es.content)])));
    });
  }, [pid]);

  useEffect(() => {
    usersApi.getProjectMembers(pid).then((r) => setProjectMembers(r.data)).catch(() => {});
  }, [pid]);

  const items = run?.items ?? [];
  const navigationItems = useMemo(() => orderedExecutableItems(items), [items]);

  const currentItem = useMemo(() => {
    if (itemId != null) {
      const byId = items.find((item) => item.id === itemId);
      if (byId) return byId;
    }
    const byTestCaseId = items.find((item) => item.testCaseId === currentParamId && item.parentOutlineId == null);
    if (byTestCaseId && !itemId) return byTestCaseId;
    const outlineChild = items.find((item) => item.testCaseId === currentParamId && item.parentOutlineId != null);
    if (outlineChild) return outlineChild;
    return items.find((item) => item.id === currentParamId) ?? null;
  }, [items, itemId, currentParamId]);

  const currentIndex = currentItem
    ? navigationItems.findIndex((item) => item.id === currentItem.id)
    : -1;
  const prevItem = currentIndex > 0 ? navigationItems[currentIndex - 1] : null;
  const nextItem = currentIndex >= 0 && currentIndex < navigationItems.length - 1
    ? navigationItems[currentIndex + 1]
    : null;

  const handleItemUpdate = (
    updatedItemId: number,
    payload: {
      itemPatch: Partial<TestRunItem>;
      runPatch?: Partial<Pick<TestRun, 'status' | 'startedAt' | 'finishedAt'>>;
    },
  ) => {
    setRun((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: payload.runPatch?.status ?? prev.status,
        startedAt: payload.runPatch?.startedAt ?? prev.startedAt,
        finishedAt: payload.runPatch?.finishedAt ?? prev.finishedAt,
        items: prev.items.map((item) => (item.id === updatedItemId ? { ...item, ...payload.itemPatch } : item)),
      };
    });
  };

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  if (error || !run) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8">
        <p className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">{error ?? 'Not found.'}</p>
        <Link href={`/projects/${pid}/test-runs`} className="text-sm text-[var(--accent)] hover:underline mt-2 inline-block">
          ← Back to test runs
        </Link>
      </div>
    );
  }

  if (!currentItem) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8">
        <p className="rounded-[var(--rounded-md)] bg-[var(--destructive)]/10 px-3 py-2 text-sm text-[var(--destructive)]">Test case execution not found in this test run.</p>
        <Link href={`/projects/${pid}/test-runs/${rid}`} className="text-sm text-[var(--accent)] hover:underline mt-2 inline-block">
          ← Back to test run
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="space-y-1">
          <Link
            href={`/projects/${pid}/test-runs/${rid}${repairReturn}`}
            className="inline-flex items-center gap-1 text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            {repairJob ? 'Back to repair report' : 'Back to Test Run'}
          </Link>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            {run.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {prevItem ? (
            <Link
              href={itemHref(pid, rid, prevItem, buildQuery)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--foreground)] hover:bg-[var(--surface-300)]"
            >
              ← Prev
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted-foreground)] cursor-not-allowed"
            >
              ← Prev
            </button>
          )}

          {nextItem ? (
            <Link
              href={itemHref(pid, rid, nextItem, buildQuery)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--foreground)] hover:bg-[var(--surface-300)]"
            >
              Next →
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted-foreground)] cursor-not-allowed"
            >
              Next →
            </button>
          )}
        </div>
      </div>

      <ItemRow
        runId={rid}
        item={currentItem}
        onUpdate={handleItemUpdate}
        onDelete={() => {}}
        embeddedMap={embeddedMap}
        defaultExpanded
        hideDelete
        resultsLocked={run?.executionMode === 'automated'}
        projectMembers={projectMembers}
        buildQuery={buildQuery}
      />
    </div>
  );
}
