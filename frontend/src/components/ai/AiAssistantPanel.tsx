'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAppStore } from '@/store';
import { aiChatApi } from '@/lib/api/ai-chat';
import type { ChatSession } from '@/lib/api/ai-chat';
import { cn } from '@/lib/cn';
import { SUGGESTED_PROMPTS } from './constants';
import FolderPickerCard from './FolderPickerCard';
import { IconDockRight, IconFloat, IconMaximize, IconRestore } from './icons';
import MessageActions from './MessageActions';
import MessageBubble from './MessageBubble';
import ProposalReviewCard from './ProposalReviewCard';
import SessionList from './SessionList';
import TestCaseUpdateReviewCard from './TestCaseUpdateReviewCard';
import TestRunReviewCard from './TestRunReviewCard';
import JiraQualityPanel from './JiraQualityPanel';
import { parseTestCaseIdFromPath } from './utils';
import { usePanelLayout } from './hooks/usePanelLayout';
import { useSessionManagement } from './hooks/useSessionManagement';
import { useChatMessages } from './hooks/useChatMessages';
import { useModelCatalog } from './hooks/useModelCatalog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/Select';

export default function AiAssistantPanel() {
  const { activeProjectId } = useAppStore();
  const pathname = usePathname();

  const layout = usePanelLayout();
  const sessions = useSessionManagement(activeProjectId);
  const chat = useChatMessages({
    projectId: activeProjectId,
    activeSession: sessions.activeSession,
    setActiveSession: sessions.setActiveSession,
    setSessions: sessions.setSessions,
    pathname: pathname ?? '',
    testCaseId: parseTestCaseIdFromPath(pathname ?? '') ?? null,
    newChatSessionPending: sessions.newChatSessionPending,
  });
  const models = useModelCatalog({
    open: layout.open,
    view: layout.view,
    activeSession: sessions.activeSession,
    setActiveSession: sessions.setActiveSession,
    setSessions: sessions.setSessions,
  });
  const [uploadingContext, setUploadingContext] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sessionRequestIdRef = useRef(0);

  const openSession = useCallback(async (session: ChatSession) => {
    const requestId = ++sessionRequestIdRef.current;
    sessions.setActiveSession(session);
    layout.setView('chat');
    chat.resetChatState();
    try {
      const res = await aiChatApi.getSession(session.id);
      if (sessionRequestIdRef.current !== requestId) return;
      chat.setMessages(res.data.messages);
    } catch {
      // Preserve current silent-failure behavior.
    }
  }, [sessions.setActiveSession, layout.setView, chat.resetChatState, chat.setMessages]);

  const startNewChat = useCallback(async () => {
    if (!activeProjectId) return;
    const requestId = ++sessionRequestIdRef.current;
    chat.resetChatState();
    layout.setView('chat');
    sessions.setActiveSession(null);
    sessions.setNewChatSessionPending(true);
    try {
      const sessionRes = await aiChatApi.createSession(activeProjectId);
      if (sessionRequestIdRef.current !== requestId) return;
      sessions.setActiveSession(sessionRes.data);
      sessions.setSessions((prev) => [sessionRes.data, ...prev]);
    } catch {
      if (sessionRequestIdRef.current === requestId) {
        sessions.setActiveSession(null);
      }
    } finally {
      if (sessionRequestIdRef.current === requestId) {
        sessions.setNewChatSessionPending(false);
      }
    }
  }, [activeProjectId, chat.resetChatState, layout.setView, sessions.setActiveSession, sessions.setNewChatSessionPending, sessions.setSessions]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chat.messages, chat.loading]);

  useEffect(() => {
    if (layout.view === 'chat') {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [layout.view]);

  const projectId = activeProjectId;
  if (!projectId) return null;

  const panelContainerClass = cn(
    'z-50 flex flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface-card)]',
    layout.mode === 'float' && 'fixed bottom-[72px] right-4 h-[520px] max-h-[calc(100vh-88px)] w-80 rounded-2xl',
    layout.mode === 'maximized' && 'fixed inset-4 rounded-2xl',
    layout.mode === 'docked' && 'fixed right-0 top-0 h-screen w-96 border-b-0 border-r-0 border-t-0',
  );

  const lastAssistantMsgId = [...chat.messages].reverse().find((message) => message.role === 'assistant')?.id;
  const fallbackFolderOptions = [...(chat.pendingFolderOptionsMap?.entries?.() ?? [])][0]?.[1] ?? null;
  const fallbackProposals = [...(chat.pendingProposalsMap?.entries?.() ?? [])][0]?.[1] ?? null;
  const fallbackTestRun = [...(chat.pendingTestRunMap?.entries?.() ?? [])][0]?.[1] ?? null;
  const fallbackTestCaseUpdate = [...(chat.pendingTestCaseUpdateMap?.entries?.() ?? [])][0]?.[1] ?? null;
  const fallbackJiraQuality = chat.jiraQualityResult ?? [...(chat.pendingJiraQualityMap?.entries?.() ?? [])][0]?.[1] ?? null;

  return (
    <>
      {layout.open && layout.mode === 'maximized' && (
        <div
          className="fixed inset-0 z-40 bg-black/30"
          onClick={layout.closePanel}
        />
      )}

      {layout.open && (
        <div className={panelContainerClass}>
          <div className="shrink-0 border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-2">
                {layout.view === 'chat' && (
                  <button
                    onClick={() => {
                      layout.setView('list');
                      sessions.loadSessions();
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
                  {layout.view === 'chat' && sessions.activeSession?.title
                    ? sessions.activeSession.title
                    : 'Tessa AI Assistant'}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-0.5">
                {layout.view === 'list' && (
                  <button
                    type="button"
                    disabled={sessions.newChatSessionPending}
                    onClick={() => void startNewChat()}
                    className="mr-1 rounded-md px-2 py-1 text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/10 hover:text-[var(--primary-active)] disabled:opacity-50"
                  >
                    {sessions.newChatSessionPending ? '…' : '+ New'}
                  </button>
                )}
                {layout.mode !== 'float' && (
                  <button
                    onClick={() => layout.setMode('float')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Float"
                  >
                    <IconFloat />
                  </button>
                )}
                {layout.mode !== 'docked' && (
                  <button
                    onClick={() => layout.setMode('docked')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Dock to right"
                  >
                    <IconDockRight />
                  </button>
                )}
                {layout.mode !== 'maximized' && (
                  <button
                    onClick={() => layout.setMode('maximized')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Maximize"
                  >
                    <IconMaximize />
                  </button>
                )}
                {layout.mode === 'maximized' && (
                  <button
                    onClick={() => layout.setMode('float')}
                    className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--surface-200)] hover:text-[var(--foreground)]"
                    title="Restore"
                  >
                    <IconRestore />
                  </button>
                )}
                <button
                  onClick={layout.closePanel}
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

          {layout.view === 'list' ? (
            <div className="flex-1 overflow-y-auto">
              <SessionList
                sessions={sessions.sessions}
                sessionsLoading={sessions.sessionsLoading}
                deletingId={sessions.deletingId}
                newChatPending={sessions.newChatSessionPending}
                onStartNewChat={() => void startNewChat()}
                onOpenSession={openSession}
                onDelete={sessions.handleDelete}
              />
            </div>
          ) : (
            <>
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-3">
                {chat.messages.length === 0 && !chat.loading && (
                  <div className="flex flex-col gap-3">
                    <p className="pt-2 text-center text-[13px] text-[var(--muted-foreground)]">
                      Use two lanes: Quick help for read-only guidance and Workflows for execution tasks like test generation, coverage analysis, Jira generation, and automation planning.
                    </p>
                    <div className="mt-1 flex flex-col gap-1.5">
                      {SUGGESTED_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          onClick={() => chat.sendMessage(prompt)}
                          className="rounded-lg border border-[var(--border)] px-3 py-2 text-left text-[13px] text-[var(--body)] transition-colors hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-200)]"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {chat.messages.map((message) => (
                  <div key={message.id}>
                    <MessageBubble
                      message={message}
                      projectId={projectId}
                      onNavigate={layout.closePanel}
                      thinking={message.thinking ? { text: message.thinking, seconds: message.thinkingSeconds ?? 0 } : null}
                    />
                    {message.role === 'assistant' && (
                      <MessageActions
                        message={message}
                        isLastAssistant={message.id === lastAssistantMsgId && !chat.loading}
                        onFeedback={chat.handleFeedback}
                        onRegenerate={chat.handleRegenerate}
                        regenerating={chat.regeneratingMessageId === message.id}
                      />
                    )}
                  </div>
                ))}

                {chat.loading && (chat.streamingContent || chat.streamingThinking) && (
                  <MessageBubble
                    message={{
                      id: -1,
                      role: 'assistant',
                      content: chat.streamingContent,
                      references: null,
                      knowledgeReferences: null,
                      createdAt: new Date().toISOString(),
                      feedback: null,
                    }}
                    projectId={projectId}
                    onNavigate={layout.closePanel}
                    thinking={chat.streamingThinking ? { text: chat.streamingThinking, seconds: chat.streamingThinkingSeconds } : null}
                  />
                )}

                {chat.loading && !chat.streamingContent && (
                  <div className="flex items-start gap-2">
                    <div className="rounded-2xl rounded-bl-sm bg-[var(--surface-200)] px-3 py-2">
                      {chat.streamingStatus ? (
                        <p className="text-[13px] text-[var(--muted-foreground)]">{chat.streamingStatus}</p>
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

                {(chat.activePanel?.panelType === 'folder_picker' || (!chat.activePanel && fallbackFolderOptions)) && (
                  <FolderPickerCard
                    projectId={projectId}
                    options={chat.activePanel?.panelType === 'folder_picker' ? chat.activePanel.payload : fallbackFolderOptions}
                    onSelect={(folder) => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingFolderOptionsMap === 'function') {
                        chat.setPendingFolderOptionsMap(new Map());
                      }
                      chat.sendMessage(`Use folder: ${folder.name} (ID: ${folder.id})`);
                    }}
                  />
                )}

                {(chat.activePanel?.panelType === 'proposal_review' || (!chat.activePanel && fallbackProposals)) && (
                  <ProposalReviewCard
                    payload={chat.activePanel?.panelType === 'proposal_review' ? chat.activePanel.payload : fallbackProposals}
                    projectId={projectId}
                    onSuccess={chat.interruptedSession ? () => chat.handleProposalDecision('approved') : undefined}
                    onDismiss={() => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingProposalsMap === 'function') {
                        chat.setPendingProposalsMap(new Map());
                      }
                      if (chat.interruptedSession) {
                        chat.handleProposalDecision('rejected');
                      }
                    }}
                  />
                )}

                {(chat.activePanel?.panelType === 'test_run_review' || (!chat.activePanel && fallbackTestRun)) && (
                  <TestRunReviewCard
                    payload={chat.activePanel?.panelType === 'test_run_review' ? chat.activePanel.payload : fallbackTestRun}
                    projectId={projectId}
                    onDismiss={() => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingTestRunMap === 'function') {
                        chat.setPendingTestRunMap(new Map());
                      }
                    }}
                  />
                )}

                {(chat.activePanel?.panelType === 'test_case_update_review' || (!chat.activePanel && fallbackTestCaseUpdate)) && (
                  <TestCaseUpdateReviewCard
                    payload={chat.activePanel?.panelType === 'test_case_update_review' ? chat.activePanel.payload : fallbackTestCaseUpdate}
                    onDismiss={() => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingTestCaseUpdateMap === 'function') {
                        chat.setPendingTestCaseUpdateMap(new Map());
                      }
                    }}
                  />
                )}

                {(chat.activePanel?.panelType === 'jira_quality'
                  || (!!fallbackJiraQuality
                    && chat.activePanel?.panelType !== 'proposal_review'
                    && chat.activePanel?.panelType !== 'test_run_review'
                    && chat.activePanel?.panelType !== 'test_case_update_review')) && (
                  <JiraQualityPanel
                    result={chat.activePanel?.panelType === 'jira_quality' ? chat.activePanel.payload : fallbackJiraQuality}
                    onDismiss={() => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingJiraQualityMap === 'function') {
                        chat.setPendingJiraQualityMap(new Map());
                      }
                    }}
                    onGenerateFull={(ticketId) => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingJiraQualityMap === 'function') {
                        chat.setPendingJiraQualityMap(new Map());
                      }
                      chat.sendMessage(`[QC READY] Generate full test cases for ${ticketId}`);
                    }}
                    onGeneratePartial={(ticketId, mode) => {
                      if (typeof chat.setActivePanel === 'function') {
                        chat.setActivePanel(null);
                      } else if (typeof chat.setPendingJiraQualityMap === 'function') {
                        chat.setPendingJiraQualityMap(new Map());
                      }
                      chat.sendMessage(`[QC PARTIAL:${mode}] Generate test cases for ${ticketId}`);
                    }}
                    onStartClarification={(questions) => {
                      chat.startClarification(questions);
                    }}
                  />
                )}

                <div ref={messagesEndRef} />
              </div>

              <div className="shrink-0 border-t border-[var(--border)] bg-[var(--surface-card)] px-3 py-3">
                {sessions.newChatSessionPending && (
                  <p className="mb-2 text-[11px] text-[var(--muted-foreground)]">Preparing chat…</p>
                )}
                <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-200)] transition-colors focus-within:border-[var(--hairline-strong)]">
                  {sessions.activeSession && !!chat.contextFiles?.length && (
                    <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
                      <div className="flex items-center gap-2 text-[11px] text-[var(--muted-foreground)]">
                        <span>Context Files</span>
                        {chat.contextFiles?.length ? <span>({chat.contextFiles.length})</span> : null}
                      </div>
                      {uploadingContext ? <span className="text-[11px] text-[var(--muted-foreground)]">Uploading…</span> : null}
                    </div>
                  )}
                  {!!chat.contextFiles?.length && sessions.activeSession && (
                    <div className="max-h-20 overflow-y-auto border-b border-[var(--border)] px-3 py-2">
                      <div className="flex flex-col gap-1">
                        {chat.contextFiles.map((f) => (
                          <div key={f.id} className="flex items-center justify-between text-[11px]">
                            <span className="truncate text-[var(--muted-foreground)]">{f.name}</span>
                            <div className="ml-2 flex items-center gap-1">
                              <button
                                type="button"
                                className="rounded px-1.5 py-0.5 text-[var(--accent)] hover:bg-[var(--surface-100)]"
                                onClick={async () => {
                                  if (!sessions.activeSession) return;
                                  await aiChatApi.promoteContextFile(sessions.activeSession.id, f.id, { name: f.name });
                                  await aiChatApi.deleteContextFile(sessions.activeSession.id, f.id).catch(() => undefined);
                                  chat.sendMessage(`Promoted "${f.name}" to product knowledge.`);
                                }}
                              >
                                Promote
                              </button>
                              <button
                                type="button"
                                className="rounded px-1.5 py-0.5 text-[var(--destructive)] hover:bg-[var(--surface-100)]"
                                onClick={async () => {
                                  if (!sessions.activeSession) return;
                                  await aiChatApi.deleteContextFile(sessions.activeSession.id, f.id);
                                  chat.sendMessage(`Removed "${f.name}" from session context.`);
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="px-3 pt-2.5">
                    <textarea
                      ref={inputRef}
                      rows={1}
                      value={chat.input}
                      onChange={(event) => chat.setInput(event.target.value)}
                      onKeyDown={chat.handleKeyDown}
                      placeholder={chat.interruptedSession ? 'Review the proposals above before continuing…' : 'Quick help or Workflow request…'}
                      disabled={chat.loading || !!chat.interruptedSession || sessions.newChatSessionPending}
                      className="max-h-24 w-full resize-none overflow-y-auto border-none bg-transparent pb-2 text-sm leading-5 text-[var(--foreground)] outline-none placeholder:text-[var(--muted-foreground)]"
                      style={{ height: '20px' }}
                      onInput={(event) => {
                        const target = event.currentTarget;
                        target.style.height = '20px';
                        target.style.height = `${Math.min(target.scrollHeight, 96)}px`;
                      }}
                    />
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.md,.txt,text/markdown,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={async (event) => {
                      const picked = event.target.files?.[0];
                      if (!picked || !sessions.activeSession) return;
                      setUploadingContext(true);
                      try {
                        await aiChatApi.uploadContextFile(sessions.activeSession.id, picked);
                        // Trigger server to emit fresh panel payload on next turn
                        chat.sendMessage(`Use attached file "${picked.name}" as context for next responses.`);
                      } catch {
                        // keep silent behavior
                      } finally {
                        event.currentTarget.value = '';
                        setUploadingContext(false);
                      }
                    }}
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-2.5 py-2">
                    <button
                      type="button"
                      disabled={uploadingContext || !sessions.activeSession}
                      onClick={() => fileInputRef.current?.click()}
                      className="shrink-0 rounded-md border border-[var(--border)] px-2 py-1 text-sm leading-none text-[var(--body)] hover:bg-[var(--surface-100)] disabled:opacity-50"
                      title="Attach file"
                      aria-label="Attach file"
                    >
                      +
                    </button>
                    <div className="ml-auto" />
                    {models.modelCatalog ? (
                      <div className="min-w-0 max-w-[55%] shrink">
                        <Select
                          disabled={models.modelSelectBusy || !sessions.activeSession?.id || sessions.newChatSessionPending}
                          value={sessions.activeSession?.selectedModelCardId ? String(sessions.activeSession.selectedModelCardId) : '__default__'}
                          onValueChange={(value) => void models.handleSessionModelChange(value === '__default__' ? '' : value)}
                        >
                          <SelectTrigger
                            className="min-w-0 max-w-full truncate rounded-md border border-[var(--border)] bg-[var(--surface-card)] px-1.5 py-1 text-[11px] text-[var(--foreground)] outline-none focus:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
                            title="Applies to your next assistant reply. You can change this at any time between messages."
                          >
                            <SelectValue placeholder={`Platform default${models.modelCatalog.defaultSystemModelCardId ? '' : ' (Gemini via env if configured)'}`} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__default__">Platform default</SelectItem>
                            {models.modelCatalog.cards
                              .filter((c) => c.supportsChatTools)
                              .map((c) => (
                                <SelectItem key={c.id} value={String(c.id)}>
                                  {c.displayName} ({c.provider}
                                  {c.model ? ` · ${c.model}` : ''}
                                  {c.isDefault ? ' · default' : ''}
                                  {c.kind === 'personal' ? ' · yours' : ''})
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    {chat.loading ? (
                      <button
                        onClick={chat.stopStreaming}
                        className="shrink-0 rounded-full border border-[var(--destructive)]/40 p-1 text-[var(--destructive)] transition-colors hover:bg-[var(--destructive)]/10"
                        title="Stop"
                      >
                        <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                          <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none" />
                        </svg>
                      </button>
                    ) : (
                      <button
                        onClick={() => chat.sendMessage(chat.input)}
                        disabled={!chat.input.trim() || !!chat.interruptedSession || sessions.newChatSessionPending}
                        className="shrink-0 rounded-full bg-[var(--accent)] p-1 text-[var(--card)] transition-colors hover:opacity-90 disabled:opacity-50"
                        title="Send"
                      >
                        <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15V9m0 0l-3 3m3-3l3 3" />
                        </svg>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {(!layout.open || layout.mode === 'float') && (
        <div className="fixed bottom-4 right-4 z-50">
          <button
            onClick={() => {
              if (layout.open) {
                layout.closePanel();
              } else {
                layout.openPanel();
                sessions.loadSessions();
              }
            }}
            className={cn(
              'flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold transition-all',
              layout.open
                ? 'bg-[var(--surface-200)] text-[var(--foreground)] hover:bg-[var(--surface-300)]'
                : 'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-active)]',
            )}
          >
            <span className="text-base leading-none">✦</span>
            <span>Ask Tessa</span>
          </button>
        </div>
      )}
    </>
  );
}
