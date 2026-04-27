'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { usePathname } from 'next/navigation';
import { useAppStore } from '@/store';
import { aiChatApi, streamMessage, resumeSession } from '@/lib/api/ai-chat';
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

  const startNewChat = useCallback(() => {
    setActiveSession(null);
    resetChatState();
    setView('chat');
  }, [resetChatState]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !projectId || loading) return;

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
  }, [activeSession, loading, pathname, projectId, testCaseId]);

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

  if (!projectId) return null;

  const panelContainerClass = cn(
    'z-50 flex flex-col overflow-hidden border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900',
    mode === 'float' && 'fixed bottom-[72px] right-4 h-[520px] max-h-[calc(100vh-88px)] w-80 rounded-2xl shadow-2xl',
    mode === 'maximized' && 'fixed inset-4 rounded-2xl shadow-2xl',
    mode === 'docked' && 'fixed right-0 top-0 h-screen w-96 border-b-0 border-r-0 border-t-0 shadow-xl',
  );

  const lastAssistantMsgId = [...messages].reverse().find((message) => message.role === 'assistant')?.id;

  return (
    <>
      {open && mode === 'maximized' && (
        <div
          className="fixed inset-0 z-40 bg-black/30 dark:bg-black/50"
          onClick={closePanel}
        />
      )}

      {open && (
        <div className={panelContainerClass}>
          <div className="shrink-0 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-2">
                {view === 'chat' && (
                  <button
                    onClick={() => {
                      setView('list');
                      loadSessions();
                    }}
                    className="mr-1 shrink-0 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                    title="Back to sessions"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                  </button>
                )}
                <span className="shrink-0 text-sm text-purple-500">✦</span>
                <span className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {view === 'chat' && activeSession?.title ? activeSession.title : 'AI Assistant'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {view === 'list' && (
                  <button
                    onClick={startNewChat}
                    className="mr-1 rounded-md px-2 py-1 text-xs font-medium text-brand-600 hover:bg-brand-50 hover:text-brand-700 dark:text-brand-400 dark:hover:bg-brand-900/20"
                  >
                    + New
                  </button>
                )}
                {mode !== 'float' && (
                  <button
                    onClick={() => setMode('float')}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    title="Float"
                  >
                    <IconFloat />
                  </button>
                )}
                {mode !== 'docked' && (
                  <button
                    onClick={() => setMode('docked')}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    title="Dock to right"
                  >
                    <IconDockRight />
                  </button>
                )}
                {mode !== 'maximized' && (
                  <button
                    onClick={() => setMode('maximized')}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    title="Maximize"
                  >
                    <IconMaximize />
                  </button>
                )}
                {mode === 'maximized' && (
                  <button
                    onClick={() => setMode('float')}
                    className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
                    title="Restore"
                  >
                    <IconRestore />
                  </button>
                )}
                <button
                  onClick={closePanel}
                  className="rounded-md p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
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
                onStartNewChat={startNewChat}
                onOpenSession={openSession}
                onDelete={handleDelete}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
                {messages.length === 0 && !loading && (
                  <div className="flex flex-col gap-3">
                    <p className="pt-2 text-center text-xs text-gray-500 dark:text-gray-400">
                      I can search test cases, improve existing ones with your approval, check coverage, suggest test runs, and generate new test cases from AC or Jira tickets.
                    </p>
                    <div className="mt-1 flex flex-col gap-1.5">
                      {SUGGESTED_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => sendMessage(prompt)}
                          className="rounded-lg border border-gray-200 px-3 py-2 text-left text-xs text-gray-600 transition-colors hover:border-gray-300 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-400 dark:hover:border-gray-600 dark:hover:bg-gray-800"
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
                    <div className="rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 dark:bg-gray-800">
                      {streamingStatus ? (
                        <p className="text-xs text-gray-500 dark:text-gray-400">{streamingStatus}</p>
                      ) : (
                        <div className="flex h-4 items-center gap-1">
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '0ms' }} />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '150ms' }} />
                          <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: '300ms' }} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              <div className="shrink-0 border-t border-gray-100 px-3 py-3 dark:border-gray-800">
                <div className="flex items-end gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 transition-colors focus-within:border-brand-400 dark:border-gray-700 dark:bg-gray-800 dark:focus-within:border-brand-500">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={interruptedSession ? 'Review the proposals above before continuing…' : 'Ask anything or paste AC to generate test cases…'}
                    disabled={loading || !!interruptedSession}
                    className="max-h-24 flex-1 resize-none overflow-y-auto bg-transparent text-sm leading-5 text-gray-900 outline-none placeholder:text-gray-400 dark:text-gray-100"
                    style={{ height: '20px' }}
                    onInput={(event) => {
                      const target = event.currentTarget;
                      target.style.height = '20px';
                      target.style.height = `${Math.min(target.scrollHeight, 96)}px`;
                    }}
                  />
                  <button
                    onClick={() => sendMessage(input)}
                    disabled={!input.trim() || loading || !!interruptedSession}
                    className="shrink-0 text-brand-600 transition-colors hover:text-brand-700 disabled:text-gray-300 dark:text-brand-400 dark:disabled:text-gray-600"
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
              'flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-lg transition-all',
              open
                ? 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
                : 'bg-brand-600 text-white hover:bg-brand-700',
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
