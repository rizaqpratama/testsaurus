import { useState, useCallback, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { aiChatApi, streamMessage, resumeSession } from '@/lib/api/ai-chat';
import type {
  ChatMessage,
  ChatSession,
  ChatFlowState,
  ChatPanelType,
  ContextFileAttachment,
  InterruptPayload,
  PendingProposalsPayload,
  PendingTestCaseUpdatePayload,
  PendingTestRunPayload,
  FolderOption,
} from '@/lib/api/ai-chat';
import type { JiraQualityResult } from '@testsaurus/shared';

function parseFolderSelection(input: string): { id: number; name: string } | null {
  const m = input.match(/^Use folder:\s*(.+)\s+\(ID:\s*(\d+)\)\s*$/i);
  if (!m) return null;
  const id = Number(m[2]);
  if (!Number.isFinite(id) || id <= 0) return null;
  return { id, name: m[1].trim() };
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
  type ActivePanel =
    | { panelType: 'jira_quality'; panelId: string; payload: JiraQualityResult }
    | { panelType: 'folder_picker'; panelId: string; payload: FolderOption[] }
    | { panelType: 'proposal_review'; panelId: string; payload: PendingProposalsPayload }
    | { panelType: 'test_run_review'; panelId: string; payload: PendingTestRunPayload }
    | { panelType: 'test_case_update_review'; panelId: string; payload: PendingTestCaseUpdatePayload }
    | null;

  const isPendingProposalsPayload = (payload: InterruptPayload): payload is PendingProposalsPayload =>
    typeof payload === 'object'
    && payload !== null
    && 'proposals' in payload
    && Array.isArray((payload as PendingProposalsPayload).proposals)
    && 'folderName' in payload;

  const isJiraQualityResult = (payload: unknown): payload is JiraQualityResult =>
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
  const [thinkingMap, setThinkingMap] = useState<Map<number, { text: string; seconds: number }>>(new Map());
  const [interruptedSession, setInterruptedSession] = useState<{ sessionId: number; payload: PendingProposalsPayload; messageId: number } | null>(null);
  const [flowState, setFlowState] = useState<ChatFlowState>('IDLE');
  const [contextFiles, setContextFiles] = useState<Array<Pick<ContextFileAttachment, 'id' | 'name' | 'scope' | 'contentLength'>>>([]);
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [activePanelMessageId, setActivePanelMessageId] = useState<number | null>(null);
  const [latestJiraQuality, setLatestJiraQuality] = useState<JiraQualityResult | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const streamTokenRef = useRef(0);

  const clearInteractivePanels = useCallback(() => {
    setActivePanel(null);
    setActivePanelMessageId(null);
    setInterruptedSession(null);
    setLatestJiraQuality(null);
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
    setThinkingMap(new Map());
    setActivePanel(null);
    setActivePanelMessageId(null);
    setInterruptedSession(null);
    setStreamingThinking('');
    setStreamingThinkingSeconds(0);
    setContextFiles([]);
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
      for await (const event of streamMessage(sessionId, trimmed, ctx, controller.signal)) {
        if (runToken !== streamTokenRef.current) break;
        if (event.type === 'flow_state_changed') {
          setFlowState(event.data.state);
        } else if (event.type === 'panel_cleared') {
          if (event.data.panelType === 'document_context') {
            setContextFiles([]);
          } else if (activePanel?.panelId === event.data.panelId) {
            setActivePanel(null);
            setActivePanelMessageId(null);
            if (event.data.panelType === 'proposal_review') {
              setInterruptedSession(null);
            }
          }
        } else if (event.type === 'panel_payload') {
          const { panelType, payload } = event.data as { panelType: ChatPanelType; payload: unknown };
          if (panelType === 'jira_quality' && payload && typeof payload === 'object') {
            const quality = payload as JiraQualityResult;
            setLatestJiraQuality(quality);
            setActivePanel({ panelType: 'jira_quality', panelId: event.data.panelId, payload: quality });
            setActivePanelMessageId(null);
          } else if (panelType === 'folder_picker' && Array.isArray(payload)) {
            setActivePanel({ panelType: 'folder_picker', panelId: event.data.panelId, payload: payload as FolderOption[] });
            setActivePanelMessageId(null);
          } else if (panelType === 'proposal_review' && isPendingProposalsPayload(payload as InterruptPayload)) {
            const pp = payload as PendingProposalsPayload;
            const panelMsgId = Date.now();
            setMessages((prev) => [...prev, {
              id: panelMsgId,
              role: 'assistant',
              content: `Generated ${pp.proposals.length} test case proposal(s) for folder "${pp.folderName}". Please review below.`,
              references: null,
              knowledgeReferences: null,
              createdAt: new Date().toISOString(),
              feedback: null,
            }]);
            setInterruptedSession({ sessionId: sessionId!, payload: pp, messageId: panelMsgId });
            setActivePanel({ panelType: 'proposal_review', panelId: event.data.panelId, payload: pp });
            setActivePanelMessageId(panelMsgId);
          } else if (panelType === 'test_run_review' && payload && typeof payload === 'object') {
            setActivePanel({ panelType: 'test_run_review', panelId: event.data.panelId, payload: payload as PendingTestRunPayload });
            setActivePanelMessageId(null);
          } else if (panelType === 'test_case_update_review' && payload && typeof payload === 'object') {
            setActivePanel({ panelType: 'test_case_update_review', panelId: event.data.panelId, payload: payload as PendingTestCaseUpdatePayload });
            setActivePanelMessageId(null);
          } else if (panelType === 'document_context' && Array.isArray(payload)) {
            setContextFiles(payload as Array<Pick<ContextFileAttachment, 'id' | 'name' | 'scope' | 'contentLength'>>);
          }
        } else if (event.type === 'token') {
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
          const formattedJiraQuality = formatLegacyJiraQualityJson(fullContent);
          if (formattedJiraQuality) fullContent = formattedJiraQuality;

          const rawJsonMessage = fullContent.trim();
          const shouldHideJiraRawJson = !!pendingJiraQuality && looksLikeRawGeneratedJson(rawJsonMessage);
          const shouldHideProposalRawJson = !!pendingProposals && looksLikeRawGeneratedJson(rawJsonMessage);
          const shouldHideAssistantText = (isInternalQualityGateSummary(fullContent) || shouldHideJiraRawJson)
            ? !pendingProposals && !pendingTestRun && !pendingTestCaseUpdate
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
          // Always prioritize the latest server-directed panel over any stale panel state.
          if (pendingProposals) {
            setActivePanel({ panelType: 'proposal_review', panelId: `proposal-review-${messageId}`, payload: pendingProposals });
            setActivePanelMessageId(messageId);
          } else if (pendingFolderOptions?.length) {
            setActivePanel({ panelType: 'folder_picker', panelId: `folder-picker-${messageId}`, payload: pendingFolderOptions });
            setActivePanelMessageId(messageId);
          } else if (pendingTestRun) {
            setActivePanel({ panelType: 'test_run_review', panelId: `test-run-${messageId}`, payload: pendingTestRun });
            setActivePanelMessageId(messageId);
          } else if (pendingTestCaseUpdate) {
            setActivePanel({ panelType: 'test_case_update_review', panelId: `test-case-update-${messageId}`, payload: pendingTestCaseUpdate });
            setActivePanelMessageId(messageId);
          } else if (pendingJiraQuality) {
            setLatestJiraQuality(pendingJiraQuality);
            setActivePanel({ panelType: 'jira_quality', panelId: `jira-quality-${messageId}`, payload: pendingJiraQuality });
            setActivePanelMessageId(messageId);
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
            const interruptMsgId = Date.now();
            setInterruptedSession({ sessionId: sessionId!, payload, messageId: interruptMsgId });
            setActivePanel({ panelType: 'proposal_review', panelId: `proposal-review-${interruptMsgId}`, payload });
            setActivePanelMessageId(interruptMsgId);
            break;
          } else if (isJiraQualityResult(payload)) {
            setLatestJiraQuality(payload);
            setActivePanel({ panelType: 'jira_quality', panelId: `jira-quality-interrupt-${sessionId}`, payload });
            setActivePanelMessageId(null);
          }
        } else if (event.type === 'jira_quality_check') {
          const quality = event.data.quality as JiraQualityResult;
          setLatestJiraQuality(quality);
          setActivePanel({ panelType: 'jira_quality', panelId: `jira-quality-stream-${sessionId}`, payload: quality });
          setActivePanelMessageId(null);
          continue;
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
  }, [activePanel, activeSession, clearInteractivePanels, loading, newChatSessionPending, pathname, projectId, setActiveSession, setSessions, streamingThinking, streamingThinkingSeconds, testCaseId]);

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
      if (pendingProposals) {
        setActivePanel({ panelType: 'proposal_review', panelId: `proposal-review-${newMsgId}`, payload: pendingProposals });
        setActivePanelMessageId(newMsgId);
      } else if (pendingFolderOptions?.length) {
        setActivePanel({ panelType: 'folder_picker', panelId: `folder-picker-${newMsgId}`, payload: pendingFolderOptions });
        setActivePanelMessageId(newMsgId);
      } else if (pendingTestRun) {
        setActivePanel({ panelType: 'test_run_review', panelId: `test-run-${newMsgId}`, payload: pendingTestRun });
        setActivePanelMessageId(newMsgId);
      } else if (pendingTestCaseUpdate) {
        setActivePanel({ panelType: 'test_case_update_review', panelId: `test-case-update-${newMsgId}`, payload: pendingTestCaseUpdate });
        setActivePanelMessageId(newMsgId);
      } else {
        setActivePanel(null);
        setActivePanelMessageId(null);
      }
    } catch {
      // Preserve current silent-failure behavior.
    } finally {
      setRegeneratingMessageId(null);
    }
  }, []);

  const handleProposalDecision = useCallback(async (decision: 'approved' | 'rejected') => {
    if (!interruptedSession) return;
    const { sessionId, messageId } = interruptedSession;
    setActivePanel(null);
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
    setActivePanel(null);
    setActivePanelMessageId(null);
  }, []);

  const pendingProposalsMap = activePanel?.panelType === 'proposal_review'
    ? new Map([[activePanelMessageId ?? 1, activePanel.payload]])
    : new Map<number, PendingProposalsPayload>();
  const pendingFolderOptionsMap = activePanel?.panelType === 'folder_picker'
    ? new Map([[activePanelMessageId ?? 1, activePanel.payload]])
    : new Map<number, FolderOption[]>();
  const pendingTestRunMap = activePanel?.panelType === 'test_run_review'
    ? new Map([[activePanelMessageId ?? 1, activePanel.payload]])
    : new Map<number, PendingTestRunPayload>();
  const pendingTestCaseUpdateMap = activePanel?.panelType === 'test_case_update_review'
    ? new Map([[activePanelMessageId ?? 1, activePanel.payload]])
    : new Map<number, PendingTestCaseUpdatePayload>();
  const pendingJiraQualityMap = activePanel?.panelType === 'jira_quality'
    ? new Map([[activePanelMessageId ?? 1, activePanel.payload]])
    : new Map<number, JiraQualityResult>();
  const jiraQualityResult = activePanel?.panelType === 'jira_quality' ? activePanel.payload : latestJiraQuality;
  const showQualityPanel = activePanel?.panelType === 'jira_quality';

  const setPendingProposalsMap = (next: Map<number, PendingProposalsPayload>) => {
    const first = next.entries().next().value as [number, PendingProposalsPayload] | undefined;
    if (!first) {
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setActivePanel({ panelType: 'proposal_review', panelId: `proposal-review-${first[0]}`, payload: first[1] });
    setActivePanelMessageId(first[0]);
  };
  const setPendingFolderOptionsMap = (next: Map<number, FolderOption[]>) => {
    const first = next.entries().next().value as [number, FolderOption[]] | undefined;
    if (!first) {
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setActivePanel({ panelType: 'folder_picker', panelId: `folder-picker-${first[0]}`, payload: first[1] });
    setActivePanelMessageId(first[0]);
  };
  const setPendingTestRunMap = (next: Map<number, PendingTestRunPayload>) => {
    const first = next.entries().next().value as [number, PendingTestRunPayload] | undefined;
    if (!first) {
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setActivePanel({ panelType: 'test_run_review', panelId: `test-run-${first[0]}`, payload: first[1] });
    setActivePanelMessageId(first[0]);
  };
  const setPendingTestCaseUpdateMap = (next: Map<number, PendingTestCaseUpdatePayload>) => {
    const first = next.entries().next().value as [number, PendingTestCaseUpdatePayload] | undefined;
    if (!first) {
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setActivePanel({ panelType: 'test_case_update_review', panelId: `test-case-update-${first[0]}`, payload: first[1] });
    setActivePanelMessageId(first[0]);
  };
  const setPendingJiraQualityMap = (next: Map<number, JiraQualityResult>) => {
    const first = next.entries().next().value as [number, JiraQualityResult] | undefined;
    if (!first) {
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setActivePanel({ panelType: 'jira_quality', panelId: `jira-quality-${first[0]}`, payload: first[1] });
    setActivePanelMessageId(first[0]);
  };
  const setJiraQualityResult = (next: JiraQualityResult | null) => {
    if (!next) {
      setLatestJiraQuality(null);
      setActivePanel(null);
      setActivePanelMessageId(null);
      return;
    }
    setLatestJiraQuality(next);
    setActivePanel({ panelType: 'jira_quality', panelId: `jira-quality-manual-${Date.now()}`, payload: next });
    setActivePanelMessageId(null);
  };
  const setShowQualityPanel = (next: boolean) => {
    if (!next && activePanel?.panelType === 'jira_quality') {
      setActivePanel(null);
      setActivePanelMessageId(null);
    }
  };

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
    activePanel,
    setActivePanel,
    flowState,
    contextFiles,
    thinkingMap,
    setThinkingMap,
    startClarification,
    handleProposalDecision,
    stopStreaming,
  };
}
