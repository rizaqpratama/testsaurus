'use client';

import { useState } from 'react';
import type { TestRunItem, StepStatus, SnapshotStep } from '@/types';
import { testRunsApi } from '@/lib/api/test-runs';
import { parseStepsWithTables } from '@/lib/gherkin';

const STATUS_ICON: Record<string, string> = {
  passed: '✓',
  failed: '✗',
  skipped: '→',
  error: '✗',
  other: '?',
  not_executed: '○',
};

function parseStepStatuses(raw: string | null): StepStatus[] {
  if (!raw) return [];
  try { return JSON.parse(raw) as StepStatus[]; } catch { return []; }
}

function extractSnapshotContent(snapshotSteps: unknown): string {
  if (!snapshotSteps) return '';
  if (typeof snapshotSteps === 'string') return snapshotSteps;
  if (typeof snapshotSteps === 'object') {
    const candidate = snapshotSteps as { rawContent?: unknown };
    if (typeof candidate.rawContent === 'string') return candidate.rawContent;
  }
  return '';
}

function buildPreviewText(item: TestRunItem): string {
  const tc = item.testCase;
  const refId = tc?.refId ?? '';
  const title = item.snapshotTitle ?? tc?.title ?? '';
  const lines: string[] = [];

  lines.push(`${refId} — ${title}`);
  lines.push(`Status: ${item.executionStatus.toUpperCase()}`);

  const hasSnapshotStepsList = item.snapshotStepsList && item.snapshotStepsList.length > 0;
  const stepsFromList = hasSnapshotStepsList
    ? (item.snapshotStepsList as SnapshotStep[]).map((s) => ({ text: s.text, table: s.table, docString: s.docString }))
    : [];

  const content = !hasSnapshotStepsList ? (extractSnapshotContent(item.snapshotSteps) || tc?.content || '') : '';
  const stepsFromContent = content ? parseStepsWithTables(content) : [];
  const steps = hasSnapshotStepsList ? stepsFromList : stepsFromContent;

  if (steps.length > 0) {
    lines.push('');
    lines.push('Steps:');
    const stepStatuses = parseStepStatuses(item.stepStatuses);
    steps.forEach((step, i) => {
      const ss = stepStatuses.find((s) => s.index === i && s.outlineRow === undefined);
      const icon = STATUS_ICON[ss?.status ?? 'not_executed'] ?? '○';
      lines.push(`  [${icon}] ${step.text}`);
      if (step.table && step.table.length > 0) {
        step.table.forEach((row) => lines.push(`    | ${row.join(' | ')} |`));
      }
      if (step.docString) {
        lines.push('    {code}');
        step.docString.content.split('\n').forEach((line) => lines.push(`    ${line}`));
        lines.push('    {code}');
      }
      const stepArtifacts = (item.artifacts ?? []).filter((a) => a.stepIndex === i);
      stepArtifacts.forEach((a) => {
        const prefix = a.mimeType?.startsWith('image/') ? '[image]' : '[file]';
        lines.push(`    ${prefix} ${a.originalName}`);
      });
    });
  }

  if (item.notes) {
    lines.push('');
    lines.push('Notes:');
    lines.push(item.notes);
  }

  const artifacts = (item.artifacts ?? []).filter((a) => a.stepIndex === null || a.stepIndex === undefined);
  if (artifacts.length > 0) {
    lines.push('');
    lines.push(`Attachments: ${artifacts.map((a) => a.originalName).join(', ')}`);
  }

  return lines.join('\n');
}

interface Props {
  item: TestRunItem;
  open: boolean;
  onClose: () => void;
  onPosted: (updated: TestRunItem) => void;
}

export default function JiraCommentModal({ item, open, onClose, onPosted }: Props) {
  const [ticketId, setTicketId] = useState(item.jiraTicketId ?? '');
  const [commentBody, setCommentBody] = useState(() => buildPreviewText(item));
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handlePost = async () => {
    const ticket = ticketId.trim();
    if (!ticket) {
      setError('Please enter a JIRA ticket ID.');
      return;
    }

    setPosting(true);
    setError(null);
    try {
      const res = await testRunsApi.postJiraComment(item.id, {
        ticketId: ticket,
        commentBody: commentBody !== buildPreviewText(item) ? commentBody : undefined,
      });
      onPosted(res.data);
    } catch (err: any) {
      const raw: string =
        err?.response?.data?.message ??
        err?.message ??
        'Failed to post comment.';
      const isTokenError = /personal access token|jira.*token|not configured/i.test(raw);
      setError(isTokenError
        ? 'JIRA token not configured. Go to Settings → Integrations to add your Personal Access Token.'
        : raw);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Post to JIRA</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            data-testid="jira-modal-close"
            aria-label="Close"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">JIRA Ticket ID</label>
          <input
            type="text"
            value={ticketId}
            onChange={(e) => setTicketId(e.target.value)}
            placeholder="e.g. PROJ-123"
            autoFocus
            className="w-full rounded border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-1.5 text-sm text-gray-900 dark:text-gray-100 focus:border-blue-400 focus:outline-none"
            data-testid="jira-modal-ticket-id"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Comment preview
            <span className="font-normal text-gray-400 dark:text-gray-500 ml-1">— edit before posting</span>
          </label>
          <textarea
            value={commentBody}
            onChange={(e) => setCommentBody(e.target.value)}
            rows={10}
            className="w-full rounded border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 py-2 text-xs font-mono text-gray-800 dark:text-gray-200 resize-y focus:border-gray-400 focus:outline-none"
            data-testid="jira-modal-comment"
          />
        </div>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded px-3 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            data-testid="jira-modal-cancel"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handlePost}
            disabled={posting}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
            data-testid="jira-modal-submit"
          >
            {posting ? 'Posting…' : 'Post to JIRA'}
          </button>
        </div>
      </div>
    </div>
  );
}
