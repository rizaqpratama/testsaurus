'use client';

import type { ChatMessage } from '@/lib/api/ai-chat';
import { cn } from '@/lib/cn';
import Spinner from '@/components/ui/Spinner';
import { IconRegenerate, IconThumbDown, IconThumbUp } from './icons';

export default function MessageActions({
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
    <div className="mt-1 flex items-center gap-0.5 pl-0.5">
      <button
        onClick={() => onFeedback(message.id, 'thumbs_up')}
        title="Helpful"
        className={cn(
          'rounded-md p-1 transition-colors',
          message.feedback === 'thumbs_up'
            ? 'text-[var(--accent)]'
            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
        )}
      >
        <IconThumbUp filled={message.feedback === 'thumbs_up'} />
      </button>
      <button
        onClick={() => onFeedback(message.id, 'thumbs_down')}
        title="Not helpful"
        className={cn(
          'rounded-md p-1 transition-colors',
          message.feedback === 'thumbs_down'
            ? 'text-[var(--destructive)]'
            : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
        )}
      >
        <IconThumbDown filled={message.feedback === 'thumbs_down'} />
      </button>
      {isLastAssistant && (
        <>
          <div className="mx-0.5 h-3 w-px bg-[var(--border)]" />
          <button
            onClick={() => onRegenerate(message.id)}
            disabled={regenerating}
            title="Regenerate response"
            className="rounded-md p-1 text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)] disabled:opacity-50"
          >
            {regenerating ? <Spinner className="h-3.5 w-3.5" /> : <IconRegenerate />}
          </button>
        </>
      )}
    </div>
  );
}
