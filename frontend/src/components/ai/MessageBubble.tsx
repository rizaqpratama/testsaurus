'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import type { ChatMessage, KnowledgeReference, MessageReference } from '@/lib/api/ai-chat';
import { cn } from '@/lib/cn';
import MarkdownContent from './MarkdownContent';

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
    <div className="mt-2 flex flex-wrap gap-1">
      {references.map((reference) => (
        <Link
          key={reference.id}
          href={`/projects/${projectId}/test-cases/${reference.id}`}
          onClick={onNavigate}
          title={reference.title}
          className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors border-[var(--accent)]/20 bg-[var(--accent)]/10 text-[var(--accent)] hover:bg-[var(--accent)]/20"
        >
          {reference.refId}
        </Link>
      ))}
    </div>
  );
}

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
    <div className="mt-1 flex flex-wrap gap-1">
      {references.map((reference) => (
        <Link
          key={reference.id}
          href={`/projects/${projectId}/knowledge/${reference.id}`}
          onClick={onNavigate}
          title={reference.name}
          className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors border-[var(--chart-2)]/20 bg-[var(--chart-2)]/10 text-[var(--success-ink)] hover:bg-[var(--chart-2)]/20"
        >
          <span>⬡</span>
          {reference.name}
        </Link>
      ))}
    </div>
  );
}

export default function MessageBubble({
  message,
  projectId,
  onNavigate,
  thinking,
}: {
  message: ChatMessage;
  projectId: number;
  onNavigate: () => void;
  thinking?: { text: string; seconds: number } | null;
}) {
  const isUser = message.role === 'user';
  const thinkingData = useMemo(() => {
    if (thinking?.text?.trim()) return thinking;
    if (message.thinking?.trim()) {
      return { text: message.thinking, seconds: message.thinkingSeconds ?? 0 };
    }
    return null;
  }, [message.thinking, message.thinkingSeconds, thinking]);

  return (
    <div className={cn('flex flex-col', isUser ? 'items-end' : 'items-start')}>
      {!isUser && thinkingData && (
        <details className="mb-1 w-full rounded-lg bg-[var(--surface-100)] px-2 py-1 text-[11px] text-[var(--muted-foreground)]">
          <summary className="cursor-pointer list-none select-none">
            Thinking for {thinkingData.seconds > 0 ? thinkingData.seconds : '<1'} seconds {'>'}
          </summary>
          <div className="mt-1 whitespace-pre-wrap text-[11px] leading-5 text-[var(--muted)]">
            {thinkingData.text}
          </div>
        </details>
      )}
      <div
        className={cn(
          'rounded-2xl px-3 py-2 text-sm',
          isUser
            ? 'max-w-[85%] rounded-br-sm bg-[var(--accent)] text-[var(--card)] leading-relaxed'
            : 'w-full rounded-bl-sm bg-[var(--surface-200)] text-[var(--foreground)]',
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : (
          <MarkdownContent content={message.content} />
        )}
      </div>

      {!isUser && (message.usedLlmProvider || message.usedLlmModelCardLabel) && (
        <p className="mt-1 max-w-full px-0.5 text-[11px] text-[var(--muted-foreground)]">
          {[
            message.usedLlmProvider ? message.usedLlmProvider.replace(/_/g, ' ') : null,
            message.usedLlmModelCardLabel || null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}

      {!isUser && message.references && message.references.length > 0 && (
        <div className="mt-1 w-full">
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
