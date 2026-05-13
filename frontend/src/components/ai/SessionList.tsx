'use client';

import type { MouseEvent } from 'react';
import type { ChatSession } from '@/lib/api/ai-chat';
import Spinner from '@/components/ui/Spinner';
import { formatRelativeTime } from './utils';

export default function SessionList({
  sessions,
  sessionsLoading,
  deletingId,
  newChatPending,
  onStartNewChat,
  onOpenSession,
  onDelete,
}: {
  sessions: ChatSession[];
  sessionsLoading: boolean;
  deletingId: number | null;
  newChatPending?: boolean;
  onStartNewChat: () => void;
  onOpenSession: (session: ChatSession) => void;
  onDelete: (sessionId: number, event: MouseEvent) => void;
}) {
  if (sessionsLoading) {
    return (
      <div className="flex justify-center pt-8">
        <Spinner className="h-5 w-5 text-[var(--muted-foreground)]" />
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="text-3xl text-[var(--chart-3)]">✦</span>
        <p className="text-sm text-[var(--muted-foreground)]">No conversations yet.</p>
        <button
          type="button"
          disabled={newChatPending}
          onClick={onStartNewChat}
          className="text-sm font-medium text-[var(--accent)] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          {newChatPending ? 'Starting…' : 'Start a new chat'}
        </button>
      </div>
    );
  }

  return (
    <div className="py-1">
      {sessions.map((session) => (
        <div
          key={session.id}
          className="group flex cursor-pointer items-center gap-2 px-4 py-3 hover:bg-[var(--surface-200)]"
          onClick={() => onOpenSession(session)}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[var(--foreground)]">
              {session.title ?? 'New chat'}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
              {formatRelativeTime(session.updatedAt)}
            </p>
          </div>
          <button
            onClick={(event) => onDelete(session.id, event)}
            disabled={deletingId === session.id}
            className="shrink-0 rounded p-1 text-[var(--muted-foreground)] opacity-0 transition-opacity hover:text-[var(--destructive)] group-hover:opacity-100"
            title="Delete"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 6h18" />
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              <line x1="10" x2="10" y1="11" y2="17" />
              <line x1="14" x2="14" y1="11" y2="17" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
