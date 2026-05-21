import { useState, useCallback, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { aiChatApi, streamMessage, resumeSession } from '@/lib/api/ai-chat';
import type {
  ChatMessage,
  ChatSession,
  FolderOption,
  InterruptPayload,
  PendingProposalsPayload,
  PendingTestCaseUpdatePayload,
  PendingTestRunPayload,
} from '@/lib/api/ai-chat';
import type { JiraQualityResult } from '@testsaurus/shared';

function parseFolderSelection(input: string): { id: number; name: string } | null {
  const m = input.match(/^Use folder:\s*(.+)\s+\(ID:\s*(\d+)\)\s*$/i);
  if (!m) return null;
  const id = Number(m[2]);
  if (!Number.isFinite(id) || id <= 0) return null;
  return { id, name: m[1].trim() };
}

function parseProposalArray(content: string): PendingProposalsPayload['proposals'] | null {
  const trimmed = content.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const proposals = parsed
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        title: String((p as any).title ?? '').trim(),
        content: String((p as any).content ?? '').trim(),
        priority: (['low', 'medium', 'high', 'critical'].includes(String((p as any).priority))
          ? String((p as any).priority)
          : 'medium') as 'low' | 'medium' | 'high' | 'critical',
        similarExisting: [],
      }))
      .filter((p) => p.title && p.content);
    return proposals.length ? proposals : null;
  } catch {
    return null;
  }
}

function formatLegacyJiraQualityJson(content: string): string | null {
  const trimmed = content.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (!('overall_readiness' in parsed) || !('comment' in parsed)) return null;
    const asText = (v: unknown) => (typeof v === 'string' ? v : '');
    const lines = [
      `Jira quality check result: ${asText(parsed.overall_readiness) || 'UNKNOWN'}`,
      `Requirement clarity: ${asText(parsed.requirement_clarity) || 'N/A'}`,
      `AC testability: ${asText(parsed.acceptance_criteria_testability) || 'N/A'}`,
      `Scope boundary: ${asText(parsed.scope_boundary) || 'N/A'}`,
      `Data and field rules: ${asText(parsed.data_and_field_rules) || 'N/A'}`,
      `Test data readiness: ${asText(parsed.test_data_readiness) || 'N/A'}`,
      '',
      `Notes: ${asText(parsed.comment) || 'No additional notes.'}`,
    ];
    return lines.join('\n');
  } catch {
    return null;
  }
}

function isInternalQualityGateSummary(content: string): boolean {
  return /^quality_gate\s+ticket=\S+\s+readiness=\S+\s+mode=\S+\s+score=\S+$/i.test(content.trim());
}

function looksLikeRawGeneratedJson(content: string): boolean {
  const trimmed = content.trim();
  if (!trimmed) return false;
  if (/^```json[\s\S]*```$/i.test(trimmed)) return true;
  return (trimmed.startsWith('[') && trimmed.endsWith(']'))
    || (trimmed.startsWith('{') && trimmed.endsWith('}'));
}

export interface UseChatMessagesOptions {
  projectId: number | null;
  activeSession: ChatSession | null;
  setActiveSession: React.Dispatch<React.SetStateAction<ChatSession | null>>;
  setSessions: React.Dispatch<React.SetStateAction<ChatSession[]>>;
  pathname: string;
  testCaseId: number | null;
  newChatSessionPending: boolean;
}

export function useChatMessages({
  projectId,
  activeSession,
  setActiveSession,
  setSessions,
  pathname,
  testCaseId,
  newChatSessionPending,
}: UseChatMessagesOptions) {
  const isPendingProposalsPayload = (payload: InterruptPayload): payload is PendingProposalsPayload =>
    typeof payload === 'object'
    && payload !== null
    && 'proposals' in payload
    && Array.isArray((payload as PendingProposalsPayload).proposals)
    && 'folderName' in payload;

  const isJiraQualityResult = (payload: InterruptPayload): payload is JiraQualityResult =>
    typeof payload === 'object'
    && payload !== null
    && 'readiness' in payload
    && 'generationMode' in payload
    && 'score' in payload;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingThinking, setStreamingThinking] = useState('');
  const [streamingThinkingSeconds, setStreamingThinkingSeconds] = useState(0);
  const [streamingStatus, setStreamingStatus] = useState<string | null>(null);
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<number | null>(null);
  const [pendingProposalsMap, setPendingProposalsMap] = useState<Map<number, PendingProposalsPayload>>(new Map());
  const [pendingFolderOptionsMap, setPendingFolderOptionsMap] = useState<Map<number, FolderOption[]>>(new Map());
  const [pendingTestRunMap, setPendingTestRunMap] = useState<Map<number, PendingTestRunPayload>>(new Map());
  const [pendingTestCaseUpdateMap, setPendingTestCaseUpdateMap] = useState<Map<number, PendingTestCaseUpdatePayload>>(new Map());
  const [pendingJiraQualityMap, setPendingJiraQualityMap] = useState<Map<number, JiraQualityResult>>(new Map());
  const [thinkingMap, setThinkingMap] = useState<Map<number, { text: string; seconds: number }>>(new Map());
  const [jiraQualityResult, setJiraQualityResult] = useState<JiraQualityResult | null>(null);
  const [showQualityPanel, setShowQualityPanel] = useState(false);
  const [interruptedSession, setInterruptedSession] = useState<{ sessionId: number; payload: PendingProposalsPayload; messageId: number } | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const streamTokenRef = useRef(0);
  const processedInterruptKeysRef = useRef<Set<string>>(new Set());

  const clearInteractivePanels = useCallback(() => {
    setPendingFolderOptionsMap(new Map());
    setPendingProposalsMap(new Map());
    setPendingTestRunMap(new Map());
    setPendingTestCaseUpdateMap(new Map());
    setPendingJiraQualityMap(new Map());
    setShowQualityPanel(false);
    setJiraQualityResult(null);
    setInterruptedSession(null);
  }, []);

  const stopStreaming = useCallback(() => {
    streamTokenRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setLoading(false);
    setStreamingContent('');
    setStreamingThinking('');
    setStreamingThinkingSeconds(0);
    setStreamingStatus(null);
    setMessages((prev) => [...prev, {
      id: Date.now() + 1,
      role: 'assistant',
      content: 'I stopped the response. What should I do next?',
      references: null,
      knowledgeReferences: null,
      createdAt: new Date().toISOString(),
      feedback: null,
    }]);
  }, []);

  const resetChatState = useCallback(() => {
    setMessages([]);
    setInput('');
    setPendingProposalsMap(new Map());
    setPendingFolderOptionsMap(new Map());
    setPendingTestRunMap(new Map());
    setPendingTestCaseUpdateMap(new Map());
    setPendingJiraQualityMap(new Map());
    setThinkingMap(new Map());
    setJiraQualityResult(null);
    setShowQualityPanel(false);
    setInterruptedSession(null);
    setStreamingThinking('');
    setStreamingThinkingSeconds(0);
  }, []);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || !projectId || loading || newChatSessionPending) return;

    const trimmed = text.trim();
    setInput('');
    // Any new user input should dismiss stale interrupt/pending panels.
    clearInteractivePanels();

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
    setStreamingThinking('');
    setStreamingThinkingSeconds(0);
    setStreamingStatus(null);

    try {
      streamTokenRef.current += 1;
      const runToken = streamTokenRef.current;
      const controller = new AbortController();
      streamAbortRef.current = controller;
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
      const selectedFolder = parseFolderSelection(trimmed);

      for await (const event of streamMessage(sessionId, trimmed, ctx, controller.signal)) {
        if (runToken !== streamTokenRef.current) break;
        if (event.type === 'token') {
          fullContent += event.data.text;
          setStreamingContent(fullContent);
          setStreamingStatus(null);
        } else if (event.type === 'thinking') {
          setStreamingThinking(event.data.text);
          setStreamingThinkingSeconds(event.data.elapsedSeconds);
        } else if (event.type === 'status') {
          setStreamingStatus(event.data.text);
        } else if (event.type === 'clear_tokens') {
          fullContent = '';
          setStreamingContent('');
        } else if (event.type === 'done') {
          const { messageId, references, knowledgeReferences, usedLlmProvider, usedLlmModelCardLabel, pendingProposals, pendingFolderOptions, pendingTestRun, pendingTestCaseUpdate, pendingJiraQuality } = event.data;
          let normalizedPendingProposals = pendingProposals;

          if (!normalizedPendingProposals && selectedFolder) {
            const parsed = parseProposalArray(fullContent);
            if (parsed) {
              normalizedPendingProposals = {
                proposals: parsed,
                folderId: selectedFolder.id,
                folderName: selectedFolder.name,
              };
              fullContent = `Generated ${parsed.length} test case proposal(s) for folder "${selectedFolder.name}". Please review below.`;
            }
          }
          const formattedJiraQuality = formatLegacyJiraQualityJson(fullContent);
          if (formattedJiraQuality) fullContent = formattedJiraQuality;

          const rawJsonMessage = fullContent.trim();
          const shouldHideJiraRawJson = !!pendingJiraQuality && looksLikeRawGeneratedJson(rawJsonMessage);
          const shouldHideProposalRawJson = !!normalizedPendingProposals && looksLikeRawGeneratedJson(rawJsonMessage);
          const shouldHideAssistantText = (isInternalQualityGateSummary(fullContent) || shouldHideJiraRawJson)
            ? !normalizedPendingProposals && !pendingTestRun && !pendingTestCaseUpdate
            : shouldHideProposalRawJson;

          if (!shouldHideAssistantText) {
            const finalMsg: ChatMessage = {
              id: messageId,
              role: 'assistant',
              content: fullContent,
              references: references.length > 0 ? references : null,
              knowledgeReferences: knowledgeReferences.length > 0 ? knowledgeReferences : null,
              usedLlmProvider: usedLlmProvider ?? null,
              usedLlmModelCardLabel: usedLlmModelCardLabel ?? null,
              thinking: streamingThinking || null,
              thinkingSeconds: streamingThinking ? streamingThinkingSeconds : null,
              createdAt: new Date().toISOString(),
              feedback: null,
            };
            setMessages((prev) => [...prev, finalMsg]);
          }
          setStreamingContent('');
          setStreamingThinking('');
          setStreamingThinkingSeconds(0);
          setStreamingStatus(null);
          if (streamingThinking) {
            setThinkingMap((prev) => {
              const next = new Map(prev);
              next.set(messageId, { text: streamingThinking, seconds: streamingThinkingSeconds });
              return next;
            });
          }

          if (normalizedPendingProposals) {
            setPendingProposalsMap((prev) => { const next = new Map(prev); next.set(messageId, normalizedPendingProposals); return next; });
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
          if (pendingJiraQuality) {
            setPendingJiraQualityMap((prev) => { const next = new Map(prev); next.set(messageId, pendingJiraQuality); return next; });
            // Only use global fallback panel when assistant text is intentionally hidden.
            if (shouldHideAssistantText) {
              setJiraQualityResult(pendingJiraQuality);
              setShowQualityPanel(true);
            } else {
              setJiraQualityResult(null);
              setShowQualityPanel(false);
            }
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
          const payload = event.data.payload;
          setStreamingContent('');
          setStreamingThinking('');
          setStreamingThinkingSeconds(0);
          setStreamingStatus(null);

          if (isPendingProposalsPayload(payload)) {
            const interruptKey = JSON.stringify({
              folderId: payload.folderId,
              folderName: payload.folderName,
              ticketRef: payload.ticketRef ?? '',
              count: payload.proposals.length,
              titles: payload.proposals.map((p) => p.title),
            });
            if (processedInterruptKeysRef.current.has(interruptKey)) {
              continue;
            }
            processedInterruptKeysRef.current.add(interruptKey);

            const interruptMsgId = Date.now();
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
          }

          if (isJiraQualityResult(payload)) {
            setJiraQualityResult(payload);
            setShowQualityPanel(true);
            continue;
          }
        } else if (event.type === 'jira_quality_check') {
          const quality = event.data.quality as JiraQualityResult;
          setJiraQualityResult(quality);
          setShowQualityPanel(true);
        } else if (event.type === 'error') {
          if (controller.signal.aborted || runToken !== streamTokenRef.current) break;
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
          setStreamingThinking('');
          setStreamingThinkingSeconds(0);
          setStreamingStatus(null);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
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
      setStreamingThinking('');
      setStreamingThinkingSeconds(0);
      setStreamingStatus(null);
    } finally {
      streamAbortRef.current = null;
      setLoading(false);
      setStreamingStatus(null);
    }
  }, [activeSession, clearInteractivePanels, loading, newChatSessionPending, pathname, projectId, setActiveSession, setSessions, streamingThinking, streamingThinkingSeconds, testCaseId]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      sendMessage(input);
    }
  }, [input, sendMessage]);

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
    const { sessionId, messageId } = interruptedSession;
    setPendingProposalsMap((prev) => {
      const next = new Map(prev);
      next.delete(messageId);
      return next;
    });
    setInterruptedSession(null);
    setLoading(true);
    setStreamingContent('');
    setStreamingThinking('');
    setStreamingThinkingSeconds(0);
    setStreamingStatus(null);

    try {
      streamTokenRef.current += 1;
      const runToken = streamTokenRef.current;
      const controller = new AbortController();
      streamAbortRef.current = controller;
      let fullContent = '';
      for await (const event of resumeSession(sessionId, decision, controller.signal)) {
        if (runToken !== streamTokenRef.current) break;
        if (event.type === 'token') {
          fullContent += event.data.text;
          setStreamingContent(fullContent);
          setStreamingStatus(null);
        } else if (event.type === 'thinking') {
          setStreamingThinking(event.data.text);
          setStreamingThinkingSeconds(event.data.elapsedSeconds);
        } else if (event.type === 'status') {
          setStreamingStatus(event.data.text);
        } else if (event.type === 'done') {
          const { messageId, references, knowledgeReferences, usedLlmProvider, usedLlmModelCardLabel } = event.data;
          setMessages((prev) => [...prev, {
            id: messageId,
            role: 'assistant',
            content: fullContent,
            references: references?.length > 0 ? references : null,
            knowledgeReferences: knowledgeReferences?.length > 0 ? knowledgeReferences : null,
            usedLlmProvider: usedLlmProvider ?? null,
            usedLlmModelCardLabel: usedLlmModelCardLabel ?? null,
            thinking: streamingThinking || null,
            thinkingSeconds: streamingThinking ? streamingThinkingSeconds : null,
            createdAt: new Date().toISOString(),
            feedback: null,
          }]);
          setStreamingContent('');
          setStreamingThinking('');
          setStreamingThinkingSeconds(0);
          setStreamingStatus(null);
          if (streamingThinking) {
            setThinkingMap((prev) => {
              const next = new Map(prev);
              next.set(messageId, { text: streamingThinking, seconds: streamingThinkingSeconds });
              return next;
            });
          }
        } else if (event.type === 'error') {
          if (controller.signal.aborted || runToken !== streamTokenRef.current) break;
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
          setStreamingThinking('');
          setStreamingThinkingSeconds(0);
          setStreamingStatus(null);
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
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
      setStreamingThinking('');
      setStreamingThinkingSeconds(0);
      setStreamingStatus(null);
    } finally {
      streamAbortRef.current = null;
      setLoading(false);
      setStreamingStatus(null);
    }
  }, [interruptedSession, streamingThinking, streamingThinkingSeconds]);

  const startClarification = useCallback((questions: string[]) => {
    const formatted = questions.map((q, i) => `${i + 1}. ${q}\n   Answer: `).join('\n\n');
    setInput(`Here are my answers to the clarifying questions:\n\n${formatted}`);
    setShowQualityPanel(false);
    setJiraQualityResult(null);
  }, []);

  return {
    messages,
    input,
    setInput,
    loading,
    streamingContent,
    streamingThinking,
    streamingThinkingSeconds,
    streamingStatus,
    regeneratingMessageId,
    setMessages,
    setLoading,
    setStreamingContent,
    setStreamingStatus,
    setRegeneratingMessageId,
    sendMessage,
    handleKeyDown,
    handleFeedback,
    handleRegenerate,
    resetChatState,
    pendingProposalsMap,
    setPendingProposalsMap,
    pendingFolderOptionsMap,
    setPendingFolderOptionsMap,
    pendingTestRunMap,
    setPendingTestRunMap,
    pendingTestCaseUpdateMap,
    setPendingTestCaseUpdateMap,
    interruptedSession,
    setInterruptedSession,
    jiraQualityResult,
    setJiraQualityResult,
    showQualityPanel,
    setShowQualityPanel,
    pendingJiraQualityMap,
    setPendingJiraQualityMap,
    thinkingMap,
    setThinkingMap,
    startClarification,
    handleProposalDecision,
    stopStreaming,
  };
}
