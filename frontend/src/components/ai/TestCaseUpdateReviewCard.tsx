'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { PendingTestCaseUpdatePayload } from '@/lib/api/ai-chat';
import { testCasesApi } from '@/lib/api/test-cases';
import Spinner from '@/components/ui/Spinner';

const STATUS_OPTIONS = ['draft', 'active', 'deprecated'] as const;
const PRIORITY_OPTIONS = ['low', 'medium', 'high', 'critical'] as const;

export default function TestCaseUpdateReviewCard({
  payload,
  onDismiss,
}: {
  payload: PendingTestCaseUpdatePayload;
  onDismiss: () => void;
}) {
  const [proposed, setProposed] = useState(payload.proposed);
  const [saving, setSaving] = useState(false);
  const [updated, setUpdated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changedFields = useMemo(() => {
    return [
      proposed.title !== payload.current.title ? 'title' : null,
      proposed.content !== payload.current.content ? 'content' : null,
      proposed.status !== payload.current.status ? 'status' : null,
      proposed.priority !== payload.current.priority ? 'priority' : null,
      proposed.isEmbedded !== payload.current.isEmbedded ? 'isEmbedded' : null,
    ].filter((field): field is string => Boolean(field));
  }, [payload.current, proposed]);

  async function handleUpdate() {
    if (changedFields.length === 0) return;

    setSaving(true);
    setError(null);
    try {
      await testCasesApi.update(payload.testCase.id, proposed);
      setUpdated(true);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to update the test case.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-1 w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50 text-sm dark:border-gray-700 dark:bg-gray-800/50">
      <div className="border-b border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-gray-700 dark:text-gray-300">
              Proposed update for {payload.testCase.refId ?? `#${payload.testCase.id}`}
            </div>
            <div className="truncate text-[11px] text-gray-500 dark:text-gray-400">
              {payload.testCase.title}
            </div>
          </div>
          <Link
            href={`/projects/${payload.testCase.projectId}/test-cases/${payload.testCase.id}`}
            className="shrink-0 text-[11px] text-blue-600 hover:underline dark:text-blue-400"
          >
            Open
          </Link>
        </div>
        {payload.reason && (
          <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">{payload.reason}</p>
        )}
      </div>

      {updated ? (
        <div className="flex flex-col gap-2 px-3 py-3">
          <div className="flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test case updated successfully</span>
          </div>
          <div className="flex justify-end">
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
          <div className="space-y-3 px-3 py-3">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-2 text-[11px] text-red-700 dark:border-red-900/40 dark:bg-red-950/30 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {changedFields.map((field) => (
                <span
                  key={field}
                  className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                >
                  {field}
                </span>
              ))}
              {changedFields.length === 0 && (
                <span className="text-[11px] text-gray-400 dark:text-gray-500">No changes pending</span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-400">Title</label>
              <input
                type="text"
                value={proposed.title}
                onChange={(event) => setProposed((prev) => ({ ...prev, title: event.target.value }))}
                className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-purple-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-400">Status</label>
                <select
                  value={proposed.status}
                  onChange={(event) => setProposed((prev) => ({ ...prev, status: event.target.value }))}
                  className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-purple-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-400">Priority</label>
                <select
                  value={proposed.priority}
                  onChange={(event) => setProposed((prev) => ({ ...prev, priority: event.target.value }))}
                  className="w-full rounded border border-gray-200 bg-white px-2 py-1.5 text-xs text-gray-900 outline-none focus:ring-1 focus:ring-purple-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                >
                  {PRIORITY_OPTIONS.map((priority) => (
                    <option key={priority} value={priority}>{priority}</option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={proposed.isEmbedded}
                onChange={(event) => setProposed((prev) => ({ ...prev, isEmbedded: event.target.checked }))}
                className="accent-purple-500"
              />
              Reusable scenario
            </label>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-gray-600 dark:text-gray-400">Content</label>
              <textarea
                rows={Math.min(Math.max(proposed.content.split('\n').length + 1, 8), 18)}
                value={proposed.content}
                onChange={(event) => setProposed((prev) => ({ ...prev, content: event.target.value }))}
                className="w-full resize-y rounded border border-gray-200 bg-white px-2 py-1.5 font-mono text-[11px] text-gray-800 outline-none focus:ring-1 focus:ring-purple-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-gray-200 bg-white px-3 py-2 dark:border-gray-700 dark:bg-gray-900/50">
            <button
              onClick={onDismiss}
              className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              Cancel
            </button>
            <button
              onClick={handleUpdate}
              disabled={saving || changedFields.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-purple-700 disabled:bg-gray-300 dark:disabled:bg-gray-700"
            >
              {saving ? (
                <>
                  <Spinner className="h-3 w-3" /> Updating…
                </>
              ) : (
                'Update test case'
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
