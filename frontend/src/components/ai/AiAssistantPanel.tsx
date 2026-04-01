'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { useAppStore } from '@/store';
import { aiChatApi } from '@/lib/api/ai-chat';
import type { ChatSession, ChatMessage, MessageReference, KnowledgeReference, PendingProposalsPayload, FolderOption, PendingTestRunPayload } from '@/lib/api/ai-chat';
import type { ProposedTestCase } from '@/lib/api/ai-generation';
import { testCasesApi } from '@/lib/api/test-cases';
import { testRunsApi } from '@/lib/api/test-runs';
import { foldersApi } from '@/lib/api/folders';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

type PanelMode = 'float' | 'maximized' | 'docked';

const SUGGESTED_PROMPTS = [
  'Find login test cases',
  'Check coverage for checkout flow',
  'Suggest test run for auth release',
  'Generate test cases from AC',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseTestCaseIdFromPath(pathname: string): number | undefined {
  const match = pathname.match(/\/test-cases\/(\d+)(?:\/|$)/);
  return match ? Number(match[1]) : undefined;
}

function formatRelativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function IconMaximize() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-5h-4m4 0v4m0-4l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
    </svg>
  );
}

function IconRestore() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25" />
    </svg>
  );
}

function IconDockRight() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <rect x="3" y="3" width="18" height="18" rx="2" strokeWidth={2} />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 3v18" />
    </svg>
  );
}

function IconFloat() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h8M8 14h5" />
    </svg>
  );
}

function IconThumbUp({ filled }: { filled: boolean }) {
  return filled ? (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M7.493 18.75c-.425 0-.82-.236-.975-.632A7.48 7.48 0 016 15.375c0-1.75.599-3.358 1.602-4.634.151-.192.373-.309.6-.397.473-.183.89-.514 1.212-.924a9.042 9.042 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75 2.25 2.25 0 012.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H14.23c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23h-.777zM2.331 10.977a11.969 11.969 0 00-.831 4.398 12 12 0 00.52 3.507c.26.85 1.084 1.368 1.973 1.368H4.9c.445 0 .72-.498.523-.898a8.963 8.963 0 01-.924-3.977c0-1.708.476-3.305 1.302-4.666.245-.403-.028-.959-.5-.959H4.25c-.832 0-1.612.453-1.918 1.227z" />
    </svg>
  ) : (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.5c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75A2.25 2.25 0 0116.5 4.5c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.909M14.25 9h2.25M5.909 18.75c.446 0 .72-.498.523-.898a8.963 8.963 0 01-.924-3.977c0-1.708.476-3.305 1.302-4.666.245-.403-.028-.959-.5-.959H4.25c-.832 0-1.612.453-1.918 1.227a12.012 12.012 0 00-.831 4.398 11.95 11.95 0 00.52 3.507c.26.85 1.084 1.368 1.973 1.368H5.91z" />
    </svg>
  );
}

function IconThumbDown({ filled }: { filled: boolean }) {
  return filled ? (
    <svg className="w-3.5 h-3.5" style={{ transform: 'scaleY(-1)' }} viewBox="0 0 24 24" fill="currentColor">
      <path d="M7.493 18.75c-.425 0-.82-.236-.975-.632A7.48 7.48 0 016 15.375c0-1.75.599-3.358 1.602-4.634.151-.192.373-.309.6-.397.473-.183.89-.514 1.212-.924a9.042 9.042 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75 2.25 2.25 0 012.25 2.25c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H14.23c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23h-.777zM2.331 10.977a11.969 11.969 0 00-.831 4.398 12 12 0 00.52 3.507c.26.85 1.084 1.368 1.973 1.368H4.9c.445 0 .72-.498.523-.898a8.963 8.963 0 01-.924-3.977c0-1.708.476-3.305 1.302-4.666.245-.403-.028-.959-.5-.959H4.25c-.832 0-1.612.453-1.918 1.227z" />
    </svg>
  ) : (
    <svg className="w-3.5 h-3.5" style={{ transform: 'scaleY(-1)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.5c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75A2.25 2.25 0 0116.5 4.5c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H13.48c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.909M14.25 9h2.25M5.909 18.75c.446 0 .72-.498.523-.898a8.963 8.963 0 01-.924-3.977c0-1.708.476-3.305 1.302-4.666.245-.403-.028-.959-.5-.959H4.25c-.832 0-1.612.453-1.918 1.227a12.012 12.012 0 00-.831 4.398 11.95 11.95 0 00.52 3.507c.26.85 1.084 1.368 1.973 1.368H5.91z" />
    </svg>
  );
}

function IconRegenerate() {
  return (
    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
    </svg>
  );
}

// ─── Code block with copy button ─────────────────────────────────────────────

function CodeBlock({ language, children }: { language: string; children: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(children).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="my-2 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700 text-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
        <span className="text-[10px] text-gray-500 dark:text-gray-400 font-mono">
          {language || 'code'}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[10px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
        >
          {copied ? (
            <>
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Copied
            </>
          ) : (
            <>
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 bg-gray-50 dark:bg-gray-950 leading-relaxed">
        <code className="font-mono text-gray-800 dark:text-gray-200 whitespace-pre">{children}</code>
      </pre>
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  return (
    <ReactMarkdown
      components={{
        // Block code → CodeBlock with copy button
        pre({ children }) {
          // Extract the code element from inside <pre>
          const codeEl = children as React.ReactElement<{ className?: string; children?: string }>;
          const className = codeEl?.props?.className ?? '';
          const language = className.replace('language-', '');
          const code = String(codeEl?.props?.children ?? '').replace(/\n$/, '');
          return <CodeBlock language={language} children={code} />;
        },
        // Inline code
        code({ children }) {
          return (
            <code className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 font-mono text-[11px] text-gray-800 dark:text-gray-200">
              {children}
            </code>
          );
        },
        p({ children }) {
          return <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>;
        },
        ul({ children }) {
          return <ul className="mb-2 ml-4 list-disc space-y-1">{children}</ul>;
        },
        ol({ children }) {
          return <ol className="mb-2 ml-4 list-decimal space-y-1">{children}</ol>;
        },
        li({ children }) {
          return <li className="leading-relaxed">{children}</li>;
        },
        strong({ children }) {
          return <strong className="font-semibold">{children}</strong>;
        },
        h1({ children }) {
          return <h1 className="text-base font-bold mb-2 mt-3 first:mt-0">{children}</h1>;
        },
        h2({ children }) {
          return <h2 className="text-sm font-bold mb-1.5 mt-3 first:mt-0">{children}</h2>;
        },
        h3({ children }) {
          return <h3 className="text-sm font-semibold mb-1 mt-2 first:mt-0">{children}</h3>;
        },
        hr() {
          return <hr className="my-3 border-gray-200 dark:border-gray-700" />;
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

// ─── Reference chips ──────────────────────────────────────────────────────────

function ReferenceChips({
  references,
  projectId,
  onNavigate,
}: {
  references: MessageReference[];
  projectId: number;
  onNavigate: () => void;
}) {
  if (!references.length) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-2">
      {references.map((r) => (
        <Link
          key={r.id}
          href={`/projects/${projectId}/test-cases/${r.id}`}
          onClick={onNavigate}
          title={r.title}
          className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300 hover:bg-brand-100 dark:hover:bg-brand-800/40 border border-brand-200 dark:border-brand-700/40 transition-colors"
        >
          {r.refId}
        </Link>
      ))}
    </div>
  );
}

// ─── Knowledge reference chips ────────────────────────────────────────────────

function KnowledgeReferenceChips({
  references,
  projectId,
  onNavigate,
}: {
  references: KnowledgeReference[];
  projectId: number;
  onNavigate: () => void;
}) {
  if (!references.length) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {references.map((r) => (
        <Link
          key={r.id}
          href={`/projects/${projectId}/knowledge/${r.id}`}
          onClick={onNavigate}
          title={r.name}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-800/40 border border-teal-200 dark:border-teal-700/40 transition-colors"
        >
          <span>⬡</span>
          {r.name}
        </Link>
      ))}
    </div>
  );
}

// ─── Message bubble ───────────────────────────────────────────────────────────

function MessageBubble({
  message,
  projectId,
  onNavigate,
}: {
  message: ChatMessage;
  projectId: number;
  onNavigate: () => void;
}) {
  const isUser = message.role === 'user';
  return (
    <div className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
      <div
        className={cn(
          'rounded-2xl px-3 py-2 text-sm',
          isUser
            ? 'max-w-[85%] bg-brand-600 text-white rounded-br-sm leading-relaxed'
            : 'w-full bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-gray-100 rounded-bl-sm',
        )}
      >
        {isUser
          ? <p className="whitespace-pre-wrap break-words">{message.content}</p>
          : <MarkdownContent content={message.content} />
        }
      </div>
      {!isUser && message.references && message.references.length > 0 && (
        <div className="w-full mt-1">
          <ReferenceChips
            references={message.references}
            projectId={projectId}
            onNavigate={onNavigate}
          />
        </div>
      )}
      {!isUser && message.knowledgeReferences && message.knowledgeReferences.length > 0 && (
        <div className="w-full">
          <KnowledgeReferenceChips
            references={message.knowledgeReferences}
            projectId={projectId}
            onNavigate={onNavigate}
          />
        </div>
      )}
    </div>
  );
}

// ─── Message action bar (feedback + regenerate) ───────────────────────────────

function MessageActions({
  message,
  isLastAssistant,
  onFeedback,
  onRegenerate,
  regenerating,
}: {
  message: ChatMessage;
  isLastAssistant: boolean;
  onFeedback: (messageId: number, rating: 'thumbs_up' | 'thumbs_down') => void;
  onRegenerate: (messageId: number) => void;
  regenerating: boolean;
}) {
  return (
    <div className="flex items-center gap-0.5 mt-1 pl-0.5">
      <button
        onClick={() => onFeedback(message.id, 'thumbs_up')}
        title="Helpful"
        className={cn(
          'p-1 rounded-md transition-colors',
          message.feedback === 'thumbs_up'
            ? 'text-brand-600 dark:text-brand-400'
            : 'text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400',
        )}
      >
        <IconThumbUp filled={message.feedback === 'thumbs_up'} />
      </button>
      <button
        onClick={() => onFeedback(message.id, 'thumbs_down')}
        title="Not helpful"
        className={cn(
          'p-1 rounded-md transition-colors',
          message.feedback === 'thumbs_down'
            ? 'text-red-500 dark:text-red-400'
            : 'text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400',
        )}
      >
        <IconThumbDown filled={message.feedback === 'thumbs_down'} />
      </button>
      {isLastAssistant && (
        <>
          <div className="w-px h-3 bg-gray-200 dark:bg-gray-700 mx-0.5" />
          <button
            onClick={() => onRegenerate(message.id)}
            disabled={regenerating}
            title="Regenerate response"
            className="p-1 rounded-md text-gray-300 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 disabled:opacity-50 transition-colors"
          >
            {regenerating ? <Spinner className="w-3.5 h-3.5" /> : <IconRegenerate />}
          </button>
        </>
      )}
    </div>
  );
}

// ─── Priority styles ──────────────────────────────────────────────────────────

const PRIORITY_STYLES: Record<string, string> = {
  low: 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400',
  medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
  high: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  critical: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',
};

const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

// ─── Folder picker card ───────────────────────────────────────────────────────

function FolderPickerCard({
  options,
  onSelect,
}: {
  options: FolderOption[];
  onSelect: (folder: FolderOption) => void;
}) {
  return (
    <div className="w-full mt-1 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 overflow-hidden text-sm">
      <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
        <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Select a folder</span>
      </div>
      <div className="p-2 flex flex-col gap-1 max-h-48 overflow-y-auto">
        {options.map((f) => (
          <button
            key={f.id}
            onClick={() => onSelect(f)}
            className="text-left text-xs px-3 py-1.5 rounded-lg hover:bg-white dark:hover:bg-gray-700 border border-transparent hover:border-gray-200 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300 transition-colors truncate"
            style={{ paddingLeft: `${12 + f.depth * 16}px` }}
          >
            {f.depth > 0 && <span className="text-gray-300 dark:text-gray-600 mr-1">{'└'}</span>}
            {f.name}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Proposal review card ─────────────────────────────────────────────────────

interface EditableProposal extends ProposedTestCase {
  selected: boolean;
}

function ProposalReviewCard({
  payload,
  projectId,
  onDismiss,
}: {
  payload: PendingProposalsPayload;
  projectId: number;
  onDismiss: () => void;
}) {
  const [proposals, setProposals] = useState<EditableProposal[]>(() =>
    payload.proposals.map((p) => ({ ...p, selected: true })),
  );
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createdTcs, setCreatedTcs] = useState<{ id: number; projectId: number; title: string }[] | null>(null);

  const selectedCount = proposals.filter((p) => p.selected).length;

  function updateProposal(i: number, patch: Partial<EditableProposal>) {
    setProposals((prev) => prev.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  }

  function toggleExpand(i: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }

  async function handleCreate() {
    const selected = proposals.filter((p) => p.selected);
    if (!selected.length) return;
    setCreating(true);
    const created: { id: number; projectId: number; title: string }[] = [];
    for (const p of selected) {
      try {
        const metadata: { key: string; value: string }[] = [];
        if (payload.ticketRef) metadata.push({ key: 'jiraTicketRef', value: payload.ticketRef });
        const res = await testCasesApi.create(payload.folderId, {
          title: p.title,
          content: p.content,
          priority: p.priority,
          metadata,
        });
        created.push({ id: res.data.id, projectId: res.data.projectId, title: p.title });
      } catch {
        // skip individual failures silently
      }
    }
    if (payload.suggestedBackground && payload.folderId) {
      try {
        await foldersApi.update(projectId, payload.folderId, { background: payload.suggestedBackground });
      } catch {
        // best-effort
      }
    }
    setCreatedTcs(created);
    setCreating(false);
  }

  return (
    <div className="w-full mt-1 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 overflow-hidden text-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
        <div className="flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300">
          <span className="text-purple-500">✦</span>
          <span>
            {createdTcs
              ? `Created ${createdTcs.length} test case${createdTcs.length !== 1 ? 's' : ''}`
              : `${proposals.length} proposal${proposals.length !== 1 ? 's' : ''} · ${payload.folderName}`}
          </span>
          {payload.ticketRef && !createdTcs && (
            <span className="text-gray-400 font-normal">· {payload.ticketRef}</span>
          )}
        </div>
        {!createdTcs && (
          <button
            onClick={() => {
              const allSelected = proposals.every((p) => p.selected);
              setProposals((prev) => prev.map((p) => ({ ...p, selected: !allSelected })));
            }}
            className="text-[11px] text-gray-500 hover:text-gray-700 dark:hover:text-gray-300"
          >
            {proposals.every((p) => p.selected) ? 'Deselect all' : 'Select all'}
          </button>
        )}
      </div>

      {/* Success state */}
      {createdTcs ? (
        <div className="px-3 py-3 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test cases created successfully</span>
          </div>
          <div className="flex flex-col gap-1">
            {createdTcs.map((tc) => (
              <Link
                key={tc.id}
                href={`/projects/${tc.projectId}/test-cases/${tc.id}`}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline truncate"
              >
                {tc.title}
              </Link>
            ))}
          </div>
          <div className="flex justify-end pt-1">
            <button
              onClick={onDismiss}
              className="text-xs px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Proposal list */}
          <div className="max-h-72 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
            {proposals.map((p, i) => (
              <div key={i} className={cn('px-3 py-2.5', !p.selected && 'opacity-50')}>
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={p.selected}
                    onChange={(e) => updateProposal(i, { selected: e.target.checked })}
                    className="mt-0.5 shrink-0 accent-purple-500"
                  />
                  <div className="flex-1 min-w-0">
                    {/* Title */}
                    <input
                      type="text"
                      value={p.title}
                      onChange={(e) => updateProposal(i, { title: e.target.value })}
                      className="w-full text-xs font-medium text-gray-900 dark:text-gray-100 bg-transparent border-b border-transparent hover:border-gray-200 dark:hover:border-gray-700 focus:border-purple-400 outline-none pb-0.5 mb-1.5"
                    />

                    {/* Priority + expand toggle */}
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <div className="flex gap-1">
                        {PRIORITIES.map((pri) => (
                          <button
                            key={pri}
                            onClick={() => updateProposal(i, { priority: pri })}
                            className={cn(
                              'text-[10px] px-1.5 py-0.5 rounded-full border transition-colors',
                              p.priority === pri
                                ? PRIORITY_STYLES[pri]
                                : 'border-gray-200 dark:border-gray-700 text-gray-400 hover:border-gray-300',
                            )}
                          >
                            {pri}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => toggleExpand(i)}
                        className="text-[10px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 ml-auto"
                      >
                        {expanded.has(i) ? 'Hide ▲' : 'Steps ▼'}
                      </button>
                    </div>

                    {/* Similarity warning */}
                    {p.similarExisting.length > 0 && p.similarExisting[0].similarity > 0.85 && (
                      <div className="mb-1.5 flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded px-2 py-1">
                        <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 4a8 8 0 100 16 8 8 0 000-16z" />
                        </svg>
                        Similar to {p.similarExisting[0].refId} ({Math.round(p.similarExisting[0].similarity * 100)}% match)
                      </div>
                    )}

                    {/* Gherkin content */}
                    {expanded.has(i) && (
                      <textarea
                        rows={Math.min(p.content.split('\n').length + 1, 10)}
                        value={p.content}
                        onChange={(e) => updateProposal(i, { content: e.target.value })}
                        className="w-full font-mono text-[11px] rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-gray-800 dark:text-gray-200 outline-none focus:ring-1 focus:ring-purple-400 resize-y"
                      />
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
            <button
              onClick={onDismiss}
              className="text-[11px] text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
            >
              Dismiss
            </button>
            <button
              onClick={handleCreate}
              disabled={creating || selectedCount === 0}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white font-medium transition-colors"
            >
              {creating ? (
                <><Spinner className="w-3 h-3" /> Creating…</>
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

// ─── Test run review card ─────────────────────────────────────────────────────

function TestRunReviewCard({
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

  // Search state
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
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
        setSearchResults(res.data.filter((tc: any) => !testCases.find(existing => existing.id === tc.id)));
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
        testCaseIds: testCases.map((tc) => tc.id),
      });
      setCreatedRunId(res.data.id);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to create test run');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="w-full mt-1 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 overflow-hidden text-sm">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50">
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
          className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 text-[11px]"
        >
          ✕
        </button>
      </div>

      {createdRunId ? (
        /* Success state */
        <div className="px-3 py-3 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
            <span>Test run created successfully</span>
          </div>
          <a
            href={`/projects/${projectId}/test-runs/${createdRunId}`}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
          >
            Open test run →
          </a>
          <div className="flex justify-end pt-1">
            <button
              onClick={onDismiss}
              className="text-xs px-2.5 py-1 rounded-md border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Test case list */}
          <div className="max-h-40 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800">
            {testCases.map((tc) => (
              <div key={tc.id} className="flex items-center gap-2 px-3 py-1.5 group hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                <span className="text-[11px] font-mono text-brand-600 dark:text-brand-400 shrink-0">{tc.refId}</span>
                <span className="text-[11px] text-gray-700 dark:text-gray-300 truncate flex-1">{tc.title}</span>
                <button
                  type="button"
                  onClick={() => setTestCases((prev) => prev.filter((t) => t.id !== tc.id))}
                  className="text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded"
                  title="Remove"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                  </svg>
                </button>
              </div>
            ))}
            {testCases.length === 0 && (
              <div className="text-center py-4 text-xs text-gray-500">No test cases selected</div>
            )}
          </div>

          <div className="px-3 pb-2 pt-1 border-t border-gray-100 dark:border-gray-800 relative">
            <div className="relative">
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Search to add test case…"
                className="w-full text-xs rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1 outline-none focus:ring-1 focus:ring-green-400"
              />
              {searching && (
                <div className="absolute right-2 top-1.5 opacity-50"><Spinner className="w-3 h-3" /></div>
              )}
            </div>
            {searchResults.length > 0 && (
              <div className="absolute z-10 left-3 right-3 top-full mt-1 max-h-48 overflow-y-auto rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg p-1 text-xs">
                {searchResults.map((tc) => (
                  <button
                    key={tc.id}
                    onClick={() => {
                      setTestCases((prev) => [...prev, tc]);
                      setSearchQ('');
                      setSearchResults([]);
                    }}
                    className="flex flex-col w-full text-left px-2 py-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-700 truncate"
                  >
                    <span className="font-mono text-[10px] text-brand-600 dark:text-brand-400">{tc.refId}</span>
                    <span className="truncate">{tc.title}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Name input + footer */}
          <div className="px-3 py-2 border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/50 flex flex-col gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Test run name"
              className="w-full text-xs rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-2.5 py-1.5 text-gray-900 dark:text-gray-100 outline-none focus:ring-1 focus:ring-green-400"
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
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 text-white font-medium transition-colors"
              >
                {creating ? (
                  <><Spinner className="w-3 h-3" /> Creating…</>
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

// ─── Main panel ───────────────────────────────────────────────────────────────

export default function AiAssistantPanel() {
  const { activeProjectId } = useAppStore();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PanelMode>('float');
  const [view, setView] = useState<'list' | 'chat'>('list');
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingProposalsMap, setPendingProposalsMap] = useState<Map<number, PendingProposalsPayload>>(new Map());
  const [pendingFolderOptionsMap, setPendingFolderOptionsMap] = useState<Map<number, FolderOption[]>>(new Map());
  const [pendingTestRunMap, setPendingTestRunMap] = useState<Map<number, PendingTestRunPayload>>(new Map());
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<number | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const projectId = activeProjectId;
  const testCaseId = parseTestCaseIdFromPath(pathname ?? '');

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Focus input when switching to chat view
  useEffect(() => {
    if (view === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [view]);

  const loadSessions = useCallback(async () => {
    if (!projectId) return;
    setSessionsLoading(true);
    try {
      const res = await aiChatApi.listSessions(projectId);
      setSessions(res.data);
    } catch {
      // silently ignore
    } finally {
      setSessionsLoading(false);
    }
  }, [projectId]);

  const openPanel = useCallback(() => {
    setOpen(true);
    loadSessions();
  }, [loadSessions]);

  const closePanel = useCallback(() => {
    setOpen(false);
    // Reset to float when closing so next open starts in float mode
    setMode('float');
  }, []);

  const openSession = useCallback(async (session: ChatSession) => {
    setActiveSession(session);
    setView('chat');
    setMessages([]);
    setPendingProposalsMap(new Map());
    setPendingFolderOptionsMap(new Map());
    setPendingTestRunMap(new Map());
    try {
      const res = await aiChatApi.getSession(session.id);
      setMessages(res.data.messages);
    } catch {
      // silently ignore
    }
  }, []);

  const startNewChat = useCallback(() => {
    setActiveSession(null);
    setMessages([]);
    setInput('');
    setPendingProposalsMap(new Map());
    setPendingFolderOptionsMap(new Map());
    setPendingTestRunMap(new Map());
    setView('chat');
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !projectId || loading) return;

    const trimmed = text.trim();
    setInput('');

    // Optimistically add user message
    const tempUserMsg: ChatMessage = {
      id: Date.now(),
      role: 'user',
      content: trimmed,
      references: null,
      knowledgeReferences: null,
      createdAt: new Date().toISOString(),
      feedback: null,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setLoading(true);

    try {
      let sessionId = activeSession?.id;

      // Create session on first message
      if (!sessionId) {
        const sessionRes = await aiChatApi.createSession(projectId);
        const newSession = sessionRes.data;
        setActiveSession(newSession);
        sessionId = newSession.id;
        setSessions((prev) => [newSession, ...prev]);
      }

      const res = await aiChatApi.sendMessage(sessionId, trimmed, testCaseId ? { testCaseId } : undefined);
      const { reply, references, knowledgeReferences, messageId, pendingProposals, pendingFolderOptions, pendingTestRun } = res.data;

      const assistantMsg: ChatMessage = {
        id: messageId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        createdAt: new Date().toISOString(),
        feedback: null,
      };
      setMessages((prev) => [...prev, assistantMsg]);

      // Store proposals keyed by the assistant message ID
      if (pendingProposals) {
        setPendingProposalsMap((prev) => {
          const next = new Map(prev);
          next.set(messageId, pendingProposals);
          return next;
        });
      }

      // Store folder options keyed by the assistant message ID
      if (pendingFolderOptions?.length) {
        setPendingFolderOptionsMap((prev) => {
          const next = new Map(prev);
          next.set(messageId, pendingFolderOptions);
          return next;
        });
      }

      // Store pending test run keyed by the assistant message ID
      if (pendingTestRun) {
        setPendingTestRunMap((prev) => {
          const next = new Map(prev);
          next.set(messageId, pendingTestRun);
          return next;
        });
      }

      // Update session title if it was just set (first message)
      if (!activeSession?.title) {
        setSessions((prev) =>
          prev.map((s) => (s.id === sessionId ? { ...s, title: trimmed.slice(0, 80), updatedAt: new Date().toISOString() } : s)),
        );
        if (activeSession) {
          setActiveSession((s) => s ? { ...s, title: trimmed.slice(0, 80) } : s);
        }
      }
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: err?.message ?? 'Something went wrong. Please try again.',
        references: null,
        knowledgeReferences: null,
        createdAt: new Date().toISOString(),
        feedback: null,
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  }, [activeSession, projectId, testCaseId, loading]);

  const handleDelete = useCallback(async (sessionId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setDeletingId(sessionId);
    try {
      await aiChatApi.deleteSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } finally {
      setDeletingId(null);
    }
  }, []);

  const handleFeedback = useCallback(async (messageId: number, rating: 'thumbs_up' | 'thumbs_down') => {
    setMessages((prev) => prev.map((m) => m.id === messageId ? { ...m, feedback: rating } : m));
    try {
      await aiChatApi.submitFeedback(messageId, rating);
    } catch {
      setMessages((prev) => prev.map((m) => m.id === messageId ? { ...m, feedback: null } : m));
    }
  }, []);

  const handleRegenerate = useCallback(async (messageId: number) => {
    setRegeneratingMessageId(messageId);
    try {
      const res = await aiChatApi.regenerateMessage(messageId);
      const { reply, references, knowledgeReferences, messageId: newMsgId, pendingProposals, pendingFolderOptions, pendingTestRun } = res.data;
      const newMsg: ChatMessage = {
        id: newMsgId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        createdAt: new Date().toISOString(),
        feedback: null,
      };
      setMessages((prev) => prev.filter((m) => m.id !== messageId).concat(newMsg));
      setPendingProposalsMap((prev) => { const n = new Map(prev); n.delete(messageId); if (pendingProposals) n.set(newMsgId, pendingProposals); return n; });
      setPendingFolderOptionsMap((prev) => { const n = new Map(prev); n.delete(messageId); if (pendingFolderOptions?.length) n.set(newMsgId, pendingFolderOptions); return n; });
      setPendingTestRunMap((prev) => { const n = new Map(prev); n.delete(messageId); if (pendingTestRun) n.set(newMsgId, pendingTestRun); return n; });
    } catch {
      // silently ignore — old message stays
    } finally {
      setRegeneratingMessageId(null);
    }
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  }, [input, sendMessage]);

  // Don't render if no project
  if (!projectId) return null;

  // ─── Panel container classes per mode ───────────────────────────────────────

  const panelContainerClass = cn(
    'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden z-50',
    mode === 'float' && 'fixed bottom-[72px] right-4 w-80 rounded-2xl shadow-2xl h-[520px] max-h-[calc(100vh-88px)]',
    mode === 'maximized' && 'fixed inset-4 rounded-2xl shadow-2xl',
    mode === 'docked' && 'fixed right-0 top-0 h-screen w-96 border-t-0 border-b-0 border-r-0 shadow-xl',
  );

  return (
    <>
      {/* Backdrop for maximized mode */}
      {open && mode === 'maximized' && (
        <div
          className="fixed inset-0 bg-black/30 dark:bg-black/50 z-40"
          onClick={closePanel}
        />
      )}

      {/* Panel */}
      {open && (
        <div className={panelContainerClass}>
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {view === 'chat' && (
                <button
                  onClick={() => { setView('list'); loadSessions(); }}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 mr-1 shrink-0"
                  title="Back to sessions"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
              )}
              <span className="text-purple-500 text-sm shrink-0">✦</span>
              <span className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                {view === 'chat' && activeSession?.title
                  ? activeSession.title
                  : 'AI Assistant'}
              </span>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {view === 'list' && (
                <button
                  onClick={startNewChat}
                  className="text-xs text-brand-600 dark:text-brand-400 hover:text-brand-700 font-medium px-2 py-1 rounded-md hover:bg-brand-50 dark:hover:bg-brand-900/20 mr-1"
                >
                  + New
                </button>
              )}

              {/* Mode switcher buttons */}
              {mode !== 'float' && (
                <button
                  onClick={() => setMode('float')}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Float"
                >
                  <IconFloat />
                </button>
              )}
              {mode !== 'docked' && (
                <button
                  onClick={() => setMode('docked')}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Dock to right"
                >
                  <IconDockRight />
                </button>
              )}
              {mode !== 'maximized' && (
                <button
                  onClick={() => setMode('maximized')}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Maximize"
                >
                  <IconMaximize />
                </button>
              )}
              {mode === 'maximized' && (
                <button
                  onClick={() => setMode('float')}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
                  title="Restore"
                >
                  <IconRestore />
                </button>
              )}

              <button
                onClick={closePanel}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 p-1.5 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
                title="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Content area */}
          {view === 'list' ? (
            // Session list
            <div className="flex-1 overflow-y-auto">
              {sessionsLoading ? (
                <div className="flex justify-center pt-8">
                  <Spinner className="w-5 h-5 text-gray-300" />
                </div>
              ) : sessions.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 px-6 text-center">
                  <span className="text-3xl">✦</span>
                  <p className="text-sm text-gray-500 dark:text-gray-400">No conversations yet.</p>
                  <button
                    onClick={startNewChat}
                    className="text-sm text-brand-600 dark:text-brand-400 font-medium hover:underline"
                  >
                    Start a new chat
                  </button>
                </div>
              ) : (
                <div className="py-1">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      className="flex items-center gap-2 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 cursor-pointer group"
                      onClick={() => openSession(session)}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-200 truncate">
                          {session.title ?? 'New chat'}
                        </p>
                        <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                          {formatRelativeTime(session.updatedAt)}
                        </p>
                      </div>
                      <button
                        onClick={(e) => handleDelete(session.id, e)}
                        disabled={deletingId === session.id}
                        className="opacity-0 group-hover:opacity-100 text-gray-400 hover:text-red-500 p-1 rounded shrink-0 transition-opacity"
                        title="Delete"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            // Chat view
            <>
              <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col gap-3">
                {messages.length === 0 && !loading && (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs text-gray-500 dark:text-gray-400 text-center pt-2">
                      I can search test cases, check coverage, suggest test runs, and generate new test cases from AC or Jira tickets.
                    </p>
                    <div className="flex flex-col gap-1.5 mt-1">
                      {SUGGESTED_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => sendMessage(prompt)}
                          className="text-left text-xs px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {(() => {
                  const lastAssistantMsgId = [...messages].reverse().find((m) => m.role === 'assistant')?.id;
                  return messages.map((msg) => (
                  <div key={msg.id}>
                    <MessageBubble
                      message={msg}
                      projectId={projectId}
                      onNavigate={closePanel}
                    />
                    {msg.role === 'assistant' && (
                      <MessageActions
                        message={msg}
                        isLastAssistant={msg.id === lastAssistantMsgId && !loading}
                        onFeedback={handleFeedback}
                        onRegenerate={handleRegenerate}
                        regenerating={regeneratingMessageId === msg.id}
                      />
                    )}
                    {msg.role === 'assistant' && pendingFolderOptionsMap.has(msg.id) && (
                      <FolderPickerCard
                        options={pendingFolderOptionsMap.get(msg.id)!}
                        onSelect={(folder) => {
                          // Dismiss the picker then auto-send the selection as a user message
                          setPendingFolderOptionsMap((prev) => {
                            const next = new Map(prev);
                            next.delete(msg.id);
                            return next;
                          });
                          sendMessage(`Use folder: ${folder.name} (ID: ${folder.id})`);
                        }}
                      />
                    )}
                    {msg.role === 'assistant' && pendingProposalsMap.has(msg.id) && (
                      <ProposalReviewCard
                        payload={pendingProposalsMap.get(msg.id)!}
                        projectId={projectId}
                        onDismiss={() =>
                          setPendingProposalsMap((prev) => {
                            const next = new Map(prev);
                            next.delete(msg.id);
                            return next;
                          })
                        }
                      />
                    )}
                    {msg.role === 'assistant' && pendingTestRunMap.has(msg.id) && (
                      <TestRunReviewCard
                        payload={pendingTestRunMap.get(msg.id)!}
                        projectId={projectId}
                        onDismiss={() =>
                          setPendingTestRunMap((prev) => {
                            const next = new Map(prev);
                            next.delete(msg.id);
                            return next;
                          })
                        }
                      />
                    )}
                  </div>
                  ));
                })()}

                {loading && (
                  <div className="flex items-start gap-2">
                    <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-bl-sm px-3 py-2">
                      <div className="flex gap-1 items-center h-4">
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                      </div>
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Input area */}
              <div className="px-3 py-3 border-t border-gray-100 dark:border-gray-800 shrink-0">
                <div className="flex items-end gap-2 bg-gray-50 dark:bg-gray-800 rounded-xl px-3 py-2 border border-gray-200 dark:border-gray-700 focus-within:border-brand-400 dark:focus-within:border-brand-500 transition-colors">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask anything or paste AC to generate test cases…"
                    disabled={loading}
                    className="flex-1 resize-none bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder:text-gray-400 outline-none leading-5 max-h-24 overflow-y-auto"
                    style={{ height: '20px' }}
                    onInput={(e) => {
                      const t = e.currentTarget;
                      t.style.height = '20px';
                      t.style.height = `${Math.min(t.scrollHeight, 96)}px`;
                    }}
                  />
                  <button
                    onClick={() => sendMessage(input)}
                    disabled={!input.trim() || loading}
                    className="text-brand-600 dark:text-brand-400 hover:text-brand-700 disabled:text-gray-300 dark:disabled:text-gray-600 shrink-0 transition-colors"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Toggle button — hidden in docked/maximized modes when panel is open */}
      {(!open || mode === 'float') && (
        <div className="fixed bottom-4 right-4 z-50">
          <button
            onClick={() => (open ? closePanel() : openPanel())}
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 rounded-full shadow-lg text-sm font-semibold transition-all',
              open
                ? 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
                : 'bg-brand-600 hover:bg-brand-700 text-white',
            )}
          >
            <span className="text-base leading-none">✦</span>
            <span>Ask AI</span>
          </button>
        </div>
      )}
    </>
  );
}
