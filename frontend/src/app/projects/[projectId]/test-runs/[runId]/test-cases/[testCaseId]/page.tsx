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
import Spinner from '@/components/ui/Spinner';
import { ItemRow } from '@/components/test-runs/TestRunDetail';

export default function TestRunTestCaseExecutionPage() {
  const { projectId, runId, testCaseId } = useParams<{ projectId: string; runId: string; testCaseId: string }>();
  const searchParams = useSearchParams();
  const pid = Number(projectId);
  const rid = Number(runId);
  const currentParamId = Number(testCaseId);
  const buildParam = searchParams.get('build');
  const buildIndex = buildParam && Number.isFinite(Number(buildParam)) ? Number(buildParam) : null;
  const buildQuery = buildIndex ? `?build=${buildIndex}` : '';

  const [run, setRun] = useState<TestRun | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [embeddedMap, setEmbeddedMap] = useState<Map<string, string[]>>(new Map());
  const [projectMembers, setProjectMembers] = useState<ProjectMember[]>([]);

  useEffect(() => {
    const load = async () => {
      const res = await testRunsApi.get(rid);
      let next = res.data;
      // A ?build= param selects a historical execution: swap in its items.
      if (buildIndex && next.currentExecution?.executionIndex !== buildIndex) {
        const list = await testRunsApi.listExecutions(rid, { index: buildIndex });
        const target = list.data[0];
        if (target) {
          const detail = await testRunsApi.getExecution(rid, target.id);
          next = { ...next, items: detail.data.items ?? [], bambooBuild: detail.data.bambooBuild ?? null };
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
  const currentIndex = useMemo(() => {
    const byTestCaseId = items.findIndex((i) => i.testCaseId === currentParamId);
    if (byTestCaseId !== -1) return byTestCaseId;
    return items.findIndex((i) => i.id === currentParamId);
  }, [items, currentParamId]);
  const currentItem: TestRunItem | null = currentIndex >= 0 ? items[currentIndex] : null;
  const prevItem = currentIndex > 0 ? items[currentIndex - 1] : null;
  const nextItem = currentIndex >= 0 && currentIndex < items.length - 1 ? items[currentIndex + 1] : null;

  const handleItemUpdate = (
    itemId: number,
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
        items: prev.items.map((item) => (item.id === itemId ? { ...item, ...payload.itemPatch } : item)),
      };
    });
  };

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  if (error || !run) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8">
        <p className="text-sm text-red-600">{error ?? 'Not found.'}</p>
        <Link href={`/projects/${pid}/test-runs`} className="text-sm text-blue-600 hover:underline mt-2 inline-block">
          ← Back to test runs
        </Link>
      </div>
    );
  }

  if (!currentItem) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-8">
        <p className="text-sm text-red-600">Test case execution not found in this test run.</p>
        <Link href={`/projects/${pid}/test-runs/${rid}`} className="text-sm text-blue-600 hover:underline mt-2 inline-block">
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
            href={`/projects/${pid}/test-runs/${rid}${buildQuery}`}
            className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Back to Test Run
          </Link>
          <h1 className="text-xl font-semibold text-gray-900 dark:text-gray-100">
            {run.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {prevItem ? (
            <Link
              href={`/projects/${pid}/test-runs/${rid}/test-cases/${prevItem.testCaseId}${buildQuery}`}
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              ← Prev
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-1.5 text-sm text-gray-400 cursor-not-allowed"
            >
              ← Prev
            </button>
          )}

          {nextItem ? (
            <Link
              href={`/projects/${pid}/test-runs/${rid}/test-cases/${nextItem.testCaseId}${buildQuery}`}
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-1.5 text-sm text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Next →
            </Link>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-3 py-1.5 text-sm text-gray-400 cursor-not-allowed"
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

