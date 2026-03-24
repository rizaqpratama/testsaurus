'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import { useAppStore } from '@/store';
import { aiChatApi } from '@/lib/api/ai-chat';
import type { ChatSession, ChatMessage, MessageReference } from '@/lib/api/ai-chat';
import Spinner from '@/components/ui/Spinner';
import { cn } from '@/lib/cn';

type PanelMode = 'float' | 'maximized' | 'docked';

const SUGGESTED_PROMPTS = [
  'Find login test cases',
  'Check coverage for checkout flow',
  'Suggest test run for auth release',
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
      createdAt: new Date().toISOString(),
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
      const { reply, references, messageId } = res.data;

      const assistantMsg: ChatMessage = {
        id: messageId,
        role: 'assistant',
        content: reply,
        references: references.length > 0 ? references : null,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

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
        createdAt: new Date().toISOString(),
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
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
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
                      I have context about the test cases in this project. Ask me to find scenarios, check coverage, suggest a test run, or reformat a test case.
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

                {messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    message={msg}
                    projectId={projectId}
                    onNavigate={closePanel}
                  />
                ))}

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
                    placeholder="Ask anything… (Enter to send)"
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
