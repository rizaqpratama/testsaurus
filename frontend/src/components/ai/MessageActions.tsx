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
            ? 'text-brand-600 dark:text-brand-400'
            : 'text-gray-300 hover:text-gray-500 dark:text-gray-600 dark:hover:text-gray-400',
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
            ? 'text-red-500 dark:text-red-400'
            : 'text-gray-300 hover:text-gray-500 dark:text-gray-600 dark:hover:text-gray-400',
        )}
      >
        <IconThumbDown filled={message.feedback === 'thumbs_down'} />
      </button>
      {isLastAssistant && (
        <>
          <div className="mx-0.5 h-3 w-px bg-gray-200 dark:bg-gray-700" />
          <button
            onClick={() => onRegenerate(message.id)}
            disabled={regenerating}
            title="Regenerate response"
            className="rounded-md p-1 text-gray-300 transition-colors hover:text-gray-500 disabled:opacity-50 dark:text-gray-600 dark:hover:text-gray-400"
          >
            {regenerating ? <Spinner className="h-3.5 w-3.5" /> : <IconRegenerate />}
          </button>
        </>
      )}
    </div>
  );
}
