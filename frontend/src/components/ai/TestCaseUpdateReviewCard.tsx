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
    <div className="mt-1 w-full overflow-hidden rounded-xl border bg-[var(--surface-200)] text-sm border-[var(--border)]">
      <div className="border-b bg-[var(--card)] px-3 py-2 border-[var(--border)]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-[var(--foreground)]">
              Proposed update for {payload.testCase.refId ?? `#${payload.testCase.id}`}
            </div>
            <div className="truncate text-[11px] text-[var(--muted-foreground)]">
              {payload.testCase.title}
            </div>
          </div>
          <Link
            href={`/projects/${payload.testCase.projectId}/test-cases/${payload.testCase.id}`}
            className="shrink-0 text-[11px] text-[var(--chart-3)] hover:underline"
          >
            Open
          </Link>
        </div>
        {payload.reason && (
          <p className="mt-2 text-[11px] text-[var(--muted-foreground)]">{payload.reason}</p>
        )}
      </div>

      {updated ? (
        <div className="flex flex-col gap-2 px-3 py-3">
          <div className="flex items-center gap-1.5 text-xs text-[var(--accent)]">
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test case updated successfully</span>
          </div>
          <div className="flex justify-end">
            <button
              onClick={onDismiss}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted-foreground)] hover:bg-[var(--surface-200)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-3 px-3 py-3">
            {error && (
              <div className="rounded-md border border-[var(--destructive)]/20 bg-[var(--destructive)]/10 px-2.5 py-2 text-[11px] text-[var(--destructive)]">
                {error}
              </div>
            )}
            <div className="flex flex-wrap gap-1">
              {changedFields.map((field) => (
                <span
                  key={field}
                  className="rounded-full bg-[var(--gold)]/20 px-2 py-0.5 text-[10px] font-medium text-[var(--gold)]"
                >
                  {field}
                </span>
              ))}
              {changedFields.length === 0 && (
                <span className="text-[11px] text-[var(--muted-foreground)]">No changes pending</span>
              )}
            </div>

            <div>
              <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Title</label>
              <input
                type="text"
                value={proposed.title}
                onChange={(event) => setProposed((prev) => ({ ...prev, title: event.target.value }))}
                className="w-full rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Status</label>
                <select
                  value={proposed.status}
                  onChange={(event) => setProposed((prev) => ({ ...prev, status: event.target.value as 'draft' | 'active' | 'deprecated' }))}
                  className="w-full rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Priority</label>
                <select
                  value={proposed.priority}
                  onChange={(event) => setProposed((prev) => ({ ...prev, priority: event.target.value as 'low' | 'medium' | 'high' | 'critical' }))}
                  className="w-full rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-xs text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
                >
                  {PRIORITY_OPTIONS.map((priority) => (
                    <option key={priority} value={priority}>{priority}</option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">
              <input
                type="checkbox"
                checked={proposed.isEmbedded}
                onChange={(event) => setProposed((prev) => ({ ...prev, isEmbedded: event.target.checked }))}
                className="accent-[var(--chart-3)]"
              />
              Reusable scenario
            </label>

            <div>
              <label className="mb-1 block text-[var(--title-sm)] font-semibold leading-[1.4] text-[var(--ink)]">Content</label>
              <textarea
                rows={Math.min(Math.max(proposed.content.split('\n').length + 1, 8), 18)}
                value={proposed.content}
                onChange={(event) => setProposed((prev) => ({ ...prev, content: event.target.value }))}
                className="w-full resize-y rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 font-mono text-[11px] text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--card)] px-3 py-2">
            <button
              onClick={onDismiss}
              className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Cancel
            </button>
            <button
              onClick={handleUpdate}
              disabled={saving || changedFields.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--card)] transition-colors hover:opacity-90 disabled:opacity-50"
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
