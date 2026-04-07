'use client';

import Link from 'next/link';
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
          className="inline-flex items-center rounded-full border border-brand-200 bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 transition-colors hover:bg-brand-100 dark:border-brand-700/40 dark:bg-brand-900/30 dark:text-brand-300 dark:hover:bg-brand-800/40"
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
          className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 transition-colors hover:bg-teal-100 dark:border-teal-700/40 dark:bg-teal-900/30 dark:text-teal-300 dark:hover:bg-teal-800/40"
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
            ? 'max-w-[85%] rounded-br-sm bg-brand-600 text-white leading-relaxed'
            : 'w-full rounded-bl-sm bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100',
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
        ) : (
          <MarkdownContent content={message.content} />
        )}
      </div>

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
