'use client';

import { useEffect, useState } from 'react';
import type { PendingTestRunPayload } from '@/lib/api/ai-chat';
import { testCasesApi } from '@/lib/api/test-cases';
import { testRunsApi } from '@/lib/api/test-runs';
import Spinner from '@/components/ui/Spinner';

interface SearchableTestCase {
  id: number;
  refId: string;
  title: string;
}

export default function TestRunReviewCard({
  payload,
  projectId,
  onDismiss,
}: {
  payload: PendingTestRunPayload;
  projectId: number;
  onDismiss: () => void;
}) {
  const [name, setName] = useState(() => `Test Run — ${payload.context.slice(0, 40)}`);
  const [testCases, setTestCases] = useState(payload.testCases);
  const [creating, setCreating] = useState(false);
  const [createdRunId, setCreatedRunId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<SearchableTestCase[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (searchQ.trim().length < 2) {
      setSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await testCasesApi.listByProject(projectId, { q: searchQ, limit: 10 });
        setSearchResults(
          (res.data as SearchableTestCase[]).filter(
            (testCase) => !testCases.find((existing) => existing.id === testCase.id),
          ),
        );
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQ, projectId, testCases]);

  async function handleCreate() {
    if (!name.trim()) return;

    setCreating(true);
    setError(null);

    try {
      const res = await testRunsApi.create(projectId, {
        name: name.trim(),
        testCaseIds: testCases.map((testCase) => testCase.id),
      });
      setCreatedRunId(res.data.id);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create test run');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mt-1 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 text-sm dark:border-gray-700 dark:bg-gray-800/50">
      <div className="flex items-center justify-between border-b border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
        <div className="flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300">
          <span className="text-green-500">▶</span>
          <span>
            {createdRunId
              ? 'Test run created'
              : `${testCases.length} test case${testCases.length !== 1 ? 's' : ''} suggested`}
          </span>
        </div>
        <button
          onClick={onDismiss}
          className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        >
          ✕
        </button>
      </div>

      {createdRunId ? (
        <div className="flex flex-col gap-2 px-3 py-3">
          <div className="flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test run created successfully</span>
          </div>
          <a
            href={`/projects/${projectId}/test-runs/${createdRunId}`}
            className="text-xs text-blue-600 hover:underline dark:text-blue-400"
          >
            Open test run →
          </a>
          <div className="flex justify-end pt-1">
            <button
              onClick={onDismiss}
              className="rounded-md border border-gray-200 px-2.5 py-1 text-xs text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:text-gray-400 dark:hover:bg-gray-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="max-h-40 divide-y divide-gray-100 overflow-y-auto dark:divide-gray-800">
            {testCases.map((testCase) => (
              <div
                key={testCase.id}
                className="group flex items-center gap-2 px-3 py-1.5 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <span className="shrink-0 font-mono text-[11px] text-brand-600 dark:text-brand-400">
                  {testCase.refId}
                </span>
                <span className="flex-1 truncate text-[11px] text-gray-700 dark:text-gray-300">
                  {testCase.title}
                </span>
                <button
                  type="button"
                  onClick={() => setTestCases((prev) => prev.filter((item) => item.id !== testCase.id))}
                  className="rounded p-0.5 text-gray-400 opacity-0 transition-opacity hover:text-red-500 group-hover:opacity-100"
                  title="Remove"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                    <line x1="10" x2="10" y1="11" y2="17" />
                    <line x1="14" x2="14" y1="11" y2="17" />
                  </svg>
                </button>
              </div>
            ))}
            {testCases.length === 0 && (
              <div className="py-4 text-center text-xs text-gray-500">No test cases selected</div>
            )}
          </div>

          <div className="relative border-t border-gray-100 px-3 pb-2 pt-1 dark:border-gray-800">
            <div className="relative">
              <input
                type="text"
                value={searchQ}
                onChange={(event) => setSearchQ(event.target.value)}
                placeholder="Search to add test case…"
                className="w-full rounded border border-gray-200 bg-white px-2 py-1 text-xs outline-none focus:ring-1 focus:ring-green-400 dark:border-gray-700 dark:bg-gray-900"
              />
              {searching && (
                <div className="absolute right-2 top-1.5 opacity-50">
                  <Spinner className="h-3 w-3" />
                </div>
              )}
            </div>

            {searchResults.length > 0 && (
              <div className="absolute left-3 right-3 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-md border border-gray-200 bg-white p-1 text-xs shadow-lg dark:border-gray-700 dark:bg-gray-800">
                {searchResults.map((testCase) => (
                  <button
                    key={testCase.id}
                    onClick={() => {
                      setTestCases((prev) => [...prev, testCase]);
                      setSearchQ('');
                      setSearchResults([]);
                    }}
                    className="flex w-full flex-col truncate rounded px-2 py-1.5 text-left hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    <span className="font-mono text-[10px] text-brand-600 dark:text-brand-400">
                      {testCase.refId}
                    </span>
                    <span className="truncate">{testCase.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Test run name"
              className="w-full rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-green-400 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100"
            />
            {error && <p className="text-[11px] text-red-500">{error}</p>}
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={onDismiss}
                className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
              >
                Dismiss
              </button>
              <button
                onClick={handleCreate}
                disabled={creating || !name.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-green-700 disabled:bg-gray-300 dark:disabled:bg-gray-700"
              >
                {creating ? (
                  <>
                    <Spinner className="h-3 w-3" /> Creating…
                  </>
                ) : (
                  'Create Test Run'
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
