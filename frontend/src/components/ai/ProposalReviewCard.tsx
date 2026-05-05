'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { PendingProposalsPayload } from '@/lib/api/ai-chat';
import type { ProposedTestCase } from '@/lib/api/ai-generation';
import { testCasesApi } from '@/lib/api/test-cases';
import { foldersApi } from '@/lib/api/folders';
import { cn } from '@/lib/cn';
import Spinner from '@/components/ui/Spinner';

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-[var(--chart-1)]/20 text-[var(--chart-1)]',
  medium: 'bg-[var(--gold)]/20 text-[var(--gold)]',
  high: 'bg-[var(--primary)]/20 text-[var(--primary)]',
  critical: 'bg-[var(--destructive)]/20 text-[var(--destructive)]',
};

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

interface EditableProposal extends ProposedTestCase {
  selected: boolean;
}

export default function ProposalReviewCard({
  payload,
  projectId,
  onDismiss,
  onSuccess,
}: {
  payload: PendingProposalsPayload;
  projectId: number;
  onDismiss: () => void;
  onSuccess?: () => void;
}) {
  const [proposals, setProposals] = useState<EditableProposal[]>(() =>
    payload.proposals.map((proposal) => ({ ...proposal, selected: true })),
  );
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createdTcs, setCreatedTcs] = useState<{ id: number; projectId: number; title: string }[] | null>(null);

  const selectedCount = proposals.filter((proposal) => proposal.selected).length;

  function updateProposal(index: number, patch: Partial<EditableProposal>) {
    setProposals((prev) => prev.map((proposal, currentIndex) => (
      currentIndex === index ? { ...proposal, ...patch } : proposal
    )));
  }

  function toggleExpand(index: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(index) ? next.delete(index) : next.add(index);
      return next;
    });
  }

  async function handleCreate() {
    const selected = proposals.filter((proposal) => proposal.selected);
    if (!selected.length) return;

    setCreating(true);
    const created: { id: number; projectId: number; title: string }[] = [];

    for (const proposal of selected) {
      try {
        const metadata: { key: string; value: string }[] = [];
        if (payload.ticketRef) metadata.push({ key: 'jiraTicketRef', value: payload.ticketRef });

        const res = await testCasesApi.create(payload.folderId, {
          title: proposal.title,
          content: proposal.content,
          priority: proposal.priority,
          metadata,
        });

        created.push({ id: res.data.id, projectId: res.data.projectId, title: proposal.title });
      } catch {
        // Skip individual failures silently to preserve current behavior.
      }
    }

    if (payload.suggestedBackground && payload.folderId) {
      try {
        await foldersApi.update(projectId, payload.folderId, { background: payload.suggestedBackground });
      } catch {
        // Best-effort background update.
      }
    }

    setCreatedTcs(created);
    setCreating(false);
    onSuccess?.();
  }

  return (
    <div className="mt-1 w-full overflow-hidden rounded-xl border bg-[var(--surface-200)] text-sm border-[var(--border)]">
          <div className="flex items-center justify-between border-b bg-[var(--card)] px-3 py-2 border-[var(--border)]">
        <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--foreground)]">
          <span className="text-[var(--chart-3)]">✦</span>
          <span>
            {createdTcs
              ? `Created ${createdTcs.length} test case${createdTcs.length !== 1 ? 's' : ''}`
              : `${proposals.length} proposal${proposals.length !== 1 ? 's' : ''} · ${payload.folderName}`}
          </span>
          {payload.ticketRef && !createdTcs && (
            <span className="font-normal text-[var(--muted-foreground)]">· {payload.ticketRef}</span>
          )}
        </div>
        {!createdTcs && (
          <button
            onClick={() => {
              const allSelected = proposals.every((proposal) => proposal.selected);
              setProposals((prev) => prev.map((proposal) => ({ ...proposal, selected: !allSelected })));
            }}
            className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            {proposals.every((proposal) => proposal.selected) ? 'Deselect all' : 'Select all'}
          </button>
        )}
      </div>

      {createdTcs ? (
        <div className="flex flex-col gap-2 px-3 py-3">
          <div className="flex items-center gap-1.5 text-[13px] text-[var(--accent)]">
            <svg className="h-3.5 w-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test cases created successfully</span>
          </div>
            <div className="flex flex-col gap-1">
          {createdTcs.map((testCase) => (
            <Link
              key={testCase.id}
              href={`/projects/${testCase.projectId}/test-cases/${testCase.id}`}
              className="truncate text-[13px] text-[var(--chart-3)] hover:underline"
            >
                {testCase.title}
              </Link>
            ))}
          </div>
          <div className="flex justify-end pt-1">
              <button
              onClick={onDismiss}
              className="rounded-md border border-[var(--border)] px-2.5 py-1 text-[13px] text-[var(--muted-foreground)] hover:bg-[var(--surface-200)]"
            >
              Dismiss
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || selectedCount === 0}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[13px] font-medium text-[var(--card)] transition-colors hover:opacity-90 disabled:opacity-50"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="max-h-72 divide-y overflow-y-auto divide-[var(--border)]">
            {proposals.map((proposal, index) => (
              <div key={index} className={cn('px-3 py-2.5', !proposal.selected && 'opacity-50')}>
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={proposal.selected}
                    onChange={(event) => updateProposal(index, { selected: event.target.checked })}
                    className="mt-0.5 shrink-0 accent-[var(--chart-3)]"
                  />
                  <div className="min-w-0 flex-1">
                    <input
                      type="text"
                      value={proposal.title}
                      onChange={(event) => updateProposal(index, { title: event.target.value })}
                      className="mb-1.5 w-full border-b border-transparent bg-transparent pb-0.5 text-xs font-medium text-[var(--foreground)] outline-none hover:border-[var(--border)] focus:border-[var(--chart-3)]"
                    />

                    <div className="mb-1.5 flex items-center gap-1.5">
                      <div className="flex gap-1">
                        {PRIORITIES.map((priority) => (
                        <button
                    key={priority}
                    onClick={() => updateProposal(index, { priority })}
                    className={cn(
                      'rounded-full border px-1.5 py-0.5 text-[11px] transition-colors',
                              proposal.priority === priority
                                ? PRIORITY_STYLES[priority]
                                : 'border-[var(--border)] text-[var(--muted-foreground)]',
                            )}
                          >
                            {priority}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => toggleExpand(index)}
                        className="ml-auto text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                      >
                        {expanded.has(index) ? 'Hide ▲' : 'Steps ▼'}
                      </button>
                    </div>

                    {proposal.similarExisting.length > 0 && proposal.similarExisting[0].similarity > 0.85 && (
                      <div className="mb-1.5 flex items-center gap-1 rounded border border-[var(--primary)]/20 bg-[var(--primary)]/10 px-2 py-1 text-[11px] text-[var(--primary)]">
                        <svg className="h-3 w-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 4a8 8 0 100 16 8 8 0 000-16z" />
                        </svg>
                        Similar to {proposal.similarExisting[0].refId} ({Math.round(proposal.similarExisting[0].similarity * 100)}% match)
                      </div>
                    )}

                    {expanded.has(index) && (
                      <textarea
                        rows={Math.min(proposal.content.split('\n').length + 1, 10)}
                        value={proposal.content}
                        onChange={(event) => updateProposal(index, { content: event.target.value })}
                        className="w-full resize-y rounded border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 font-mono text-[11px] text-[var(--foreground)] outline-none focus:border-[var(--ring)]"
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--card)] px-3 py-2">
            <button
              onClick={onDismiss}
              className="text-[11px] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Dismiss
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || selectedCount === 0}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--card)] transition-colors hover:opacity-90 disabled:opacity-50"
            >
              {creating ? (
                <>
                  <Spinner className="h-3 w-3" /> Creating…
                </>
              ) : (
                `Create ${selectedCount} test case${selectedCount !== 1 ? 's' : ''}`
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
