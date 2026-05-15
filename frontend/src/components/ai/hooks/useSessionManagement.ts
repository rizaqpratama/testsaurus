import { useState, useCallback } from 'react';
import type { MouseEvent } from 'react';
import { aiChatApi } from '@/lib/api/ai-chat';
import type { ChatSession } from '@/lib/api/ai-chat';

export function useSessionManagement(projectId: number | null) {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [newChatSessionPending, setNewChatSessionPending] = useState(false);

  const loadSessions = useCallback(async () => {
    if (!projectId) return;
    setSessionsLoading(true);
    try {
      const res = await aiChatApi.listSessions(projectId);
      setSessions(res.data);
    } catch {
      // Preserve current silent-failure behavior.
    } finally {
      setSessionsLoading(false);
    }
  }, [projectId]);

  const handleDelete = useCallback(async (sessionId: number, event: MouseEvent) => {
    event.stopPropagation();
    setDeletingId(sessionId);
    try {
      await aiChatApi.deleteSession(sessionId);
      setSessions((prev) => prev.filter((session) => session.id !== sessionId));
    } finally {
      setDeletingId(null);
    }
  }, []);

  return {
    sessions,
    activeSession,
    sessionsLoading,
    deletingId,
    newChatSessionPending,
    setSessions,
    setActiveSession,
    setSessionsLoading,
    setDeletingId,
    setNewChatSessionPending,
    loadSessions,
    handleDelete,
  };
}
