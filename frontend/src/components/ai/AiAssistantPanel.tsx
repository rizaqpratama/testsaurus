'use client';

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { usePathname } from 'next/navigation';
import { useAppStore } from '@/store';
import { aiChatApi, streamMessage, resumeSession } from '@/lib/api/ai-chat';
import { llmModelCardsApi } from '@/lib/api/llm-model-cards';
import type { LlmModelCardCatalogResponse } from '@/types';
import type {
  ChatMessage,
  ChatSession,
  FolderOption,
  PendingProposalsPayload,
  PendingTestCaseUpdatePayload,
  PendingTestRunPayload,
} from '@/lib/api/ai-chat';
import { cn } from '@/lib/cn';
import { PanelMode, SUGGESTED_PROMPTS } from './constants';
import FolderPickerCard from './FolderPickerCard';
import { IconDockRight, IconFloat, IconMaximize, IconRestore } from './icons';
import MessageActions from './MessageActions';
import MessageBubble from './MessageBubble';
import ProposalReviewCard from './ProposalReviewCard';
import SessionList from './SessionList';
import TestCaseUpdateReviewCard from './TestCaseUpdateReviewCard';
import TestRunReviewCard from './TestRunReviewCard';
import { parseTestCaseIdFromPath } from './utils';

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
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [pendingProposalsMap, setPendingProposalsMap] = useState<Map<number, PendingProposalsPayload>>(new Map());
  const [pendingFolderOptionsMap, setPendingFolderOptionsMap] = useState<Map<number, FolderOption[]>>(new Map());
  const [pendingTestRunMap, setPendingTestRunMap] = useState<Map<number, PendingTestRunPayload>>(new Map());
  const [pendingTestCaseUpdateMap, setPendingTestCaseUpdateMap] = useState<Map<number, PendingTestCaseUpdatePayload>>(new Map());
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<number | null>(null);
  const [interruptedSession, setInterruptedSession] = useState<{ sessionId: number; payload: PendingProposalsPayload; messageId: number } | null>(null);
  const [modelCatalog, setModelCatalog] = useState<LlmModelCardCatalogResponse | null>(null);
  const [modelSelectBusy, setModelSelectBusy] = useState(false);
  /** True while creating the empty session for "+ New" so model picker and send can bind to a session id immediately. */
  const [newChatSessionPending, setNewChatSessionPending] = useState(false);

  useEffect(() => {
    if (!open || view !== 'chat') return;
    let cancelled = false;
    llmModelCardsApi
      .getCatalog()
      .then((r) => {
        if (!cancelled) setModelCatalog(r.data);
      })
      .catch(() => {
        if (!cancelled) setModelCatalog(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, view]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const projectId = activeProjectId;
  const testCaseId = parseTestCaseIdFromPath(pathname ?? '');

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (view === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [view]);

  const resetChatState = useCallback(() => {
    setMessages([]);
    setInput('');
    setPendingProposalsMap(new Map());
    setPendingFolderOptionsMap(new Map());
    setPendingTestRunMap(new Map());
    setPendingTestCaseUpdateMap(new Map());
    setInterruptedSession(null);
  }, []);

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

  const openPanel = useCallback(() => {
    setOpen(true);
    loadSessions();
  }, [loadSessions]);

  const closePanel = useCallback(() => {
    setOpen(false);
    setMode('float');
  }, []);

  const openSession = useCallback(async (session: ChatSession) => {
    setActiveSession(session);
    setView('chat');
    resetChatState();

    try {
      const res = await aiChatApi.getSession(session.id);
      setMessages(res.data.messages);
    } catch {
      // Preserve current silent-failure behavior.
    }
  }, [resetChatState]);

  const startNewChat = useCallback(async () => {
    if (!projectId) return;
    resetChatState();
    setView('chat');
    setActiveSession(null);
    setNewChatSessionPending(true);
    try {
      const sessionRes = await aiChatApi.createSession(projectId);
      setActiveSession(sessionRes.data);
      setSessions((prev) => [sessionRes.data, ...prev]);
    } catch {
      setActiveSession(null);
    } finally {
      setNewChatSessionPending(false);
    }
  }, [projectId, resetChatState]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !projectId || loading || newChatSessionPending) return;

    const trimmed = text.trim();
    setInput('');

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
    setStreamingContent('');
    setStreamingStatus(null);

    try {
      let sessionId = activeSession?.id;

      if (!sessionId) {
        const sessionRes = await aiChatApi.createSession(projectId);
        const newSession = sessionRes.data;
        setActiveSession(newSession);
        sessionId = newSession.id;
        setSessions((prev) => [newSession, ...prev]);
      }

      let fullContent = '';
      const ctx = { ...(testCaseId ? { testCaseId } : {}), ...(pathname ? { pathname } : {}) };

      for await (const event of streamMessage(sessionId, trimmed, ctx)) {
        if (event.type === 'token') {
          fullContent += event.data.text;
          setStreamingContent(fullContent);
          setStreamingStatus(null);
        } else if (event.type === 'status') {
          setStreamingStatus(event.data.text);
        } else if (event.type === 'clear_tokens') {
          fullContent = '';
          setStreamingContent('');
        } else if (event.type === 'done') {
          const { messageId, references, knowledgeReferences, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate } = event.data;

          const finalMsg: ChatMessage = {
            id: messageId,
            role: 'assistant',
            content: fullContent,
            references: references.length > 0 ? references : null,
            knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
            createdAt: new Date().toISOString(),
            feedback: null,
          };

          setMessages((prev) => [...prev, finalMsg]);
          setStreamingContent('');
          setStreamingStatus(null);

          if (pendingProposals) {
            setPendingProposalsMap((prev) => { const next = new Map(prev); next.set(messageId, pendingProposals); return next; });
          }
          if (pendingFolderOptions?.length) {
            setPendingFolderOptionsMap((prev) => { const next = new Map(prev); next.set(messageId, pendingFolderOptions); return next; });
          }
          if (pendingTestRun) {
            setPendingTestRunMap((prev) => { const next = new Map(prev); next.set(messageId, pendingTestRun); return next; });
          }
          if (pendingTestCaseUpdate) {
            setPendingTestCaseUpdateMap((prev) => { const next = new Map(prev); next.set(messageId, pendingTestCaseUpdate); return next; });
          }

          if (!activeSession?.title) {
            setSessions((prev) =>
              prev.map((session) => (
                session.id === sessionId
                  ? { ...session, title: trimmed.slice(0, 80), updatedAt: new Date().toISOString() }
                  : session
              )),
            );
            if (activeSession) {
              setActiveSession((session) => (session ? { ...session, title: trimmed.slice(0, 80) } : session));
            }
          }
        } else if (event.type === 'interrupt') {
          const payload = (event as any).data.payload as PendingProposalsPayload;
          const interruptMsgId = Date.now();
          setStreamingContent('');
          setStreamingStatus(null);
          setMessages((prev) => [...prev, {
            id: interruptMsgId,
            role: 'assistant',
            content: `Generated ${payload.proposals.length} test case proposal(s) for folder "${payload.folderName}". Please review below.`,
            references: null,
            knowledgeReferences: null,
            createdAt: new Date().toISOString(),
            feedback: null,
          }]);
          setPendingProposalsMap((prev) => { const next = new Map(prev); next.set(interruptMsgId, payload); return next; });
          setInterruptedSession({ sessionId: sessionId!, payload, messageId: interruptMsgId });
          break;
        } else if (event.type === 'error') {
          setMessages((prev) => [...prev, {
            id: Date.now() + 1,
            role: 'assistant',
            content: event.data.message,
            references: null,
            knowledgeReferences: null,
            createdAt: new Date().toISOString(),
            feedback: null,
          }]);
          setStreamingContent('');
          setStreamingStatus(null);
        }
      }
    } catch (err: any) {
      setMessages((prev) => [...prev, {
        id: Date.now() + 1,
        role: 'assistant',
        content: err?.message ?? 'Something went wrong. Please try again.',
        references: null,
        knowledgeReferences: null,
        createdAt: new Date().toISOString(),
        feedback: null,
      }]);
      setStreamingContent('');
      setStreamingStatus(null);
    } finally {
      setLoading(false);
      setStreamingStatus(null);
    }
  }, [activeSession, loading, newChatSessionPending, pathname, projectId, testCaseId]);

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

  const handleFeedback = useCallback(async (messageId: number, rating: 'thumbs_up' | 'thumbs_down') => {
    setMessages((prev) => prev.map((message) => (
      message.id === messageId ? { ...message, feedback: rating } : message
    )));

    try {
      await aiChatApi.submitFeedback(messageId, rating);
    } catch {
      setMessages((prev) => prev.map((message) => (
        message.id === messageId ? { ...message, feedback: null } : message
      )));
    }
  }, []);

  const handleRegenerate = useCallback(async (messageId: number) => {
    setRegeneratingMessageId(messageId);

    try {
      const res = await aiChatApi.regenerateMessage(messageId);
      const {
        reply,
        references,
        knowledgeReferences,
        messageId: newMsgId,
        pendingProposals,
        pendingFolderOptions,
        pendingTestRun,
        pendingTestCaseUpdate,
      } = res.data;

      const newMsg: ChatMessage = {
        id: newMsgId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
        createdAt: new Date().toISOString(),
        feedback: null,
      };

      setMessages((prev) => prev.filter((message) => message.id !== messageId).concat(newMsg));
      setPendingProposalsMap((prev) => {
        const next = new Map(prev);
        next.delete(messageId);
        if (pendingProposals) next.set(newMsgId, pendingProposals);
        return next;
      });
      setPendingFolderOptionsMap((prev) => {
        const next = new Map(prev);
        next.delete(messageId);
        if (pendingFolderOptions?.length) next.set(newMsgId, pendingFolderOptions);
        return next;
      });
      setPendingTestRunMap((prev) => {
        const next = new Map(prev);
        next.delete(messageId);
        if (pendingTestRun) next.set(newMsgId, pendingTestRun);
        return next;
      });
      setPendingTestCaseUpdateMap((prev) => {
        const next = new Map(prev);
        next.delete(messageId);
        if (pendingTestCaseUpdate) next.set(newMsgId, pendingTestCaseUpdate);
        return next;
      });
    } catch {
      // Preserve current silent-failure behavior.
    } finally {
      setRegeneratingMessageId(null);
    }
  }, []);

  const handleProposalDecision = useCallback(async (decision: 'approved' | 'rejected') => {
    if (!interruptedSession) return;
    const { sessionId } = interruptedSession;
    setInterruptedSession(null);
    setLoading(true);
    setStreamingContent('');
    setStreamingStatus(null);

    try {
      let fullContent = '';
      for await (const event of resumeSession(sessionId, decision)) {
        if (event.type === 'token') {
          fullContent += event.data.text;
          setStreamingContent(fullContent);
          setStreamingStatus(null);
        } else if (event.type === 'status') {
          setStreamingStatus(event.data.text);
        } else if (event.type === 'done') {
          const { messageId, references, knowledgeReferences } = event.data;
          setMessages((prev) => [...prev, {
            id: messageId,
            role: 'assistant',
            content: fullContent,
            references: references?.length > 0 ? references : null,
            knowledgeReferences: knowledgeReferences?.length > 0 ? knowledgeReferences : null,
            createdAt: new Date().toISOString(),
            feedback: null,
          }]);
          setStreamingContent('');
          setStreamingStatus(null);
        } else if (event.type === 'error') {
          setMessages((prev) => [...prev, {
            id: Date.now() + 1,
            role: 'assistant',
            content: event.data.message,
            references: null,
            knowledgeReferences: null,
            createdAt: new Date().toISOString(),
            feedback: null,
          }]);
          setStreamingContent('');
          setStreamingStatus(null);
        }
      }
    } catch (err: any) {
      setMessages((prev) => [...prev, {
        id: Date.now() + 1,
        role: 'assistant',
        content: err?.message ?? 'Something went wrong. Please try again.',
        references: null,
        knowledgeReferences: null,
        createdAt: new Date().toISOString(),
        feedback: null,
      }]);
      setStreamingContent('');
      setStreamingStatus(null);
    } finally {
      setLoading(false);
      setStreamingStatus(null);
    }
  }, [interruptedSession]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage(input);
    }
  }, [input, sendMessage]);

  const handleSessionModelChange = useCallback(
    async (event: ChangeEvent<HTMLSelectElement>) => {
      if (!activeSession?.id) return;
      const value = event.target.value;
      const selectedModelCardId = value === '' ? null : Number(value);
      setModelSelectBusy(true);
      try {
        const res = await aiChatApi.patchSession(activeSession.id, { selectedModelCardId });
        setActiveSession(res.data);
        setSessions((prev) => prev.map((s) => (s.id === res.data.id ? { ...s, ...res.data } : s)));
      } catch {
        /* silent */
      } finally {
        setModelSelectBusy(false);
      }
    },
    [activeSession],
  );

  if (!projectId) return null;

  const panelContainerClass = cn(
    'z-50 flex flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface-card)]',
    mode === 'float' && 'fixed bottom-[72px] right-4 h-[520px] max-h-[calc(100vh-88px)] w-80 rounded-2xl',
    mode === 'maximized' && 'fixed inset-4 rounded-2xl',
    mode === 'docked' && 'fixed right-0 top-0 h-screen w-96 border-b-0 border-r-0 border-t-0',
  );

  const lastAssistantMsgId = [...messages].reverse().find((message) => message.role === 'assistant')?.id;

  return (
    <>
      {open && mode === 'maximized' && (
        <div
          className="fixed inset-0 z-40 bg-black/30"
          onClick={closePanel}
        />
      )}

      {open && (
        <div className={panelContainerClass}>
          <div className="shrink-0 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-2">
                {view === 'chat' && (
                  <button
                    onClick={() => {
                      setView('list');
                      loadSessions();
                    }}
                    className="mr-1 shrink-0 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    title="Back to sessions"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                )}
                <span className="shrink-0 text-sm text-[var(--accent)]">✦</span>
                <span className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {view === 'chat' && activeSession?.title ? activeSession.title : 'AI Assistant'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {view === 'list' && (
                  <button
                    type="button"
                    disabled={newChatSessionPending}
                    onClick={() => void startNewChat()}
                    className="mr-1 rounded-md px-2 py-1 text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10 hover:text-[var(--primary-active)] disabled:opacity-50"
                  >
                    {newChatSessionPending ? '…' : '+ New'}
                  </button>
                )}
                {mode !== 'float' && (
                  <button
                    onClick={() => setMode('float')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Float"
                  >
                    <IconFloat />
                  </button>
                )}
                {mode !== 'docked' && (
                  <button
                    onClick={() => setMode('docked')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Dock to right"
                  >
                    <IconDockRight />
                  </button>
                )}
                {mode !== 'maximized' && (
                  <button
                    onClick={() => setMode('maximized')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Maximize"
                  >
                    <IconMaximize />
                  </button>
                )}
                {mode === 'maximized' && (
                  <button
                    onClick={() => setMode('float')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Restore"
                  >
                    <IconRestore />
                  </button>
                )}
                <button
                  onClick={closePanel}
                  className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                  title="Close"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>
          </div>

          {view === 'list' ? (
            <div className="flex-1 overflow-y-auto">
              <SessionList
                sessions={sessions}
                sessionsLoading={sessionsLoading}
                deletingId={deletingId}
                newChatPending={newChatSessionPending}
                onStartNewChat={() => void startNewChat()}
                onOpenSession={openSession}
                onDelete={handleDelete}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
                {messages.length === 0 && !loading && (
                  <div className="flex flex-col gap-3">
                    <p className="pt-2 text-center text-[13px] text-[var(--muted-foreground)]">
                      I can search test cases, improve existing ones with your approval, check coverage, suggest test runs, and generate new test cases from AC or Jira tickets.
                    </p>
                    <div className="mt-1 flex flex-col gap-1.5">
                      {SUGGESTED_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => sendMessage(prompt)}
                          className="rounded-lg border border-[var(--border)] px-3 py-2 text-left text-[13px] text-[var(--body)] transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-200)]"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((message) => (
                  <div key={message.id}>
                    <MessageBubble
                      message={message}
                      projectId={projectId}
                      onNavigate={closePanel}
                    />
                    {message.role === 'assistant' && (
                      <MessageActions
                        message={message}
                        isLastAssistant={message.id === lastAssistantMsgId && !loading}
                        onFeedback={handleFeedback}
                        onRegenerate={handleRegenerate}
                        regenerating={regeneratingMessageId === message.id}
                      />
                    )}
                    {message.role === 'assistant' && pendingFolderOptionsMap.has(message.id) && (
                      <FolderPickerCard
                        options={pendingFolderOptionsMap.get(message.id)!}
                        onSelect={(folder) => {
                          setPendingFolderOptionsMap((prev) => {
                            const next = new Map(prev);
                            next.delete(message.id);
                            return next;
                          });
                          sendMessage(`Use folder: ${folder.name} (ID: ${folder.id})`);
                        }}
                      />
                    )}
                    {message.role === 'assistant' && pendingProposalsMap.has(message.id) && (
                      <ProposalReviewCard
                        payload={pendingProposalsMap.get(message.id)!}
                        projectId={projectId}
                        onSuccess={interruptedSession?.messageId === message.id ? () => handleProposalDecision('approved') : undefined}
                        onDismiss={() => {
                          setPendingProposalsMap((prev) => {
                            const next = new Map(prev);
                            next.delete(message.id);
                            return next;
                          });
                          if (interruptedSession?.messageId === message.id) {
                            handleProposalDecision('rejected');
                          }
                        }}
                      />
                    )}
                    {message.role === 'assistant' && pendingTestRunMap.has(message.id) && (
                      <TestRunReviewCard
                        payload={pendingTestRunMap.get(message.id)!}
                        projectId={projectId}
                        onDismiss={() =>
                          setPendingTestRunMap((prev) => {
                            const next = new Map(prev);
                            next.delete(message.id);
                            return next;
                          })
                        }
                      />
                    )}
                    {message.role === 'assistant' && pendingTestCaseUpdateMap.has(message.id) && (
                      <TestCaseUpdateReviewCard
                        payload={pendingTestCaseUpdateMap.get(message.id)!}
                        onDismiss={() =>
                          setPendingTestCaseUpdateMap((prev) => {
                            const next = new Map(prev);
                            next.delete(message.id);
                            return next;
                          })
                        }
                      />
                    )}
                  </div>
                ))}

                {loading && streamingContent && (
                  <MessageBubble
                    message={{
                      id: -1,
                      role: 'assistant',
                      content: streamingContent,
                      references: null,
                      knowledgeReferences: null,
                      createdAt: new Date().toISOString(),
                      feedback: null,
                    }}
                    projectId={projectId}
                    onNavigate={closePanel}
                  />
                )}

                {loading && !streamingContent && (
                  <div className="flex items-start gap-2">
                    <div className="rounded-2xl rounded-bl-sm bg-[var(--surface-200)] px-3 py-2">
                      {streamingStatus ? (
                        <p className="text-[13px] text-[var(--muted-foreground)]">{streamingStatus}</p>
                      ) : (
                        <div className="flex h-4 items-center gap-1">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted-foreground)]" style={{ animationDelay: '0ms' }} />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted-foreground)]" style={{ animationDelay: '150ms' }} />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--muted-foreground)]" style={{ animationDelay: '300ms' }} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-card)] px-3 py-3">
                {modelCatalog && (
                  <div className="mb-2 flex min-w-0 items-center gap-2">
                    <label htmlFor="ai-assistant-model" className="shrink-0 text-[11px] font-medium text-[var(--muted-foreground)]">
                      Model
                    </label>
                    <select
                      id="ai-assistant-model"
                      title="Applies to your next assistant reply. You can change this at any time between messages."
                      disabled={modelSelectBusy || !activeSession?.id || loading || newChatSessionPending}
                      className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--surface-200)] px-2 py-1.5 text-[12px] text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                      value={activeSession?.selectedModelCardId ?? ''}
                      onChange={(e) => void handleSessionModelChange(e)}
                    >
                      <option value="">
                        Platform default
                        {modelCatalog.defaultSystemModelCardId ? '' : ' (Gemini via env if configured)'}
                      </option>
                      {modelCatalog.cards
                        .filter((c) => c.supportsChatTools)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.displayName} ({c.provider}
                            {c.model ? ` · ${c.model}` : ''}
                            {c.isDefault ? ' · default' : ''}
                            {c.kind === 'personal' ? ' · yours' : ''})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
                {newChatSessionPending && (
                  <p className="mb-2 text-[11px] text-[var(--muted-foreground)]">Preparing chat…</p>
                )}
                <div className="flex items-end gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-200)] px-3 py-2 transition-colors focus-within:border-[var(--hairline-strong)]">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={interruptedSession ? 'Review the proposals above before continuing…' : 'Ask anything or paste AC to generate test cases…'}
                    disabled={loading || !!interruptedSession || newChatSessionPending}
                    className="max-h-24 flex-1 resize-none overflow-y-auto bg-transparent text-sm leading-5 text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)]"
                    style={{ height: '20px' }}
                    onInput={(event) => {
                      const target = event.currentTarget;
                      target.style.height = '20px';
                      target.style.height = `${Math.min(target.scrollHeight, 96)}px`;
                    }}
                  />
                  <button
                    onClick={() => sendMessage(input)}
                    disabled={!input.trim() || loading || !!interruptedSession || newChatSessionPending}
                    className="shrink-0 text-[var(--accent)] transition-colors hover:text-[var(--primary-active)] disabled:text-[var(--muted-soft)]"
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                    </svg>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {(!open || mode === 'float') && (
        <div className="fixed bottom-4 right-4 z-50">
          <button
            onClick={() => (open ? closePanel() : openPanel())}
            className={cn(
              'flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-all',
              open
                ? 'bg-[var(--surface-200)] text-[var(--foreground)] hover:bg-[var(--surface-300)]'
                : 'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-active)]',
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
