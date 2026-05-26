import { api, getAuthHeaders, streamSSE } from './client';
import type { ApiResponse } from '@/types';
import type { ProposedTestCase } from './ai-generation';
import type { JiraQualityResult } from '@testsaurus/shared';

export interface MessageReference {
  id: number;
  refId: string;
  title: string;
  similarity?: number;
}

export interface KnowledgeReference {
  id: number;
  name: string;
}

export interface ChatSession {
  id: number;
  projectId: number;
  title: string | null;
  selectedModelCardId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  references: MessageReference[] | null;
  knowledgeReferences: KnowledgeReference[] | null;
  createdAt: string;
  feedback: 'thumbs_up' | 'thumbs_down' | null;
  usedLlmModelCardId?: number | null;
  usedLlmProvider?: string | null;
  usedLlmModelCardLabel?: string | null;
  thinking?: string | null;
  thinkingSeconds?: number | null;
}

export interface SessionWithMessages extends ChatSession {
  messages: ChatMessage[];
}

export interface PendingProposalsPayload {
  proposals: ProposedTestCase[];
  folderId: number;
  folderName: string;
  ticketRef?: string;
  suggestedBackground?: string;
}
export type InterruptPayload = PendingProposalsPayload | JiraQualityResult;

export interface FolderOption {
  id: number;
  name: string;
  depth: number;
}

export interface PendingTestRunPayload {
  testCases: { id: number; refId: string; title: string }[];
  context: string;
}

export interface PendingTestCaseUpdatePayload {
  testCase: {
    id: number;
    projectId: number;
    refId?: string;
    title: string;
  };
  current: {
    title: string;
    content: string;
    status: string;
    priority: string;
    isEmbedded: boolean;
  };
  proposed: {
    title: string;
    content: string;
    status: string;
    priority: string;
    isEmbedded: boolean;
  };
  changedFields: string[];
  reason?: string;
}

export type ChatFlowState =
  | 'IDLE'
  | 'NEEDS_SOURCE'
  | 'JIRA_QUALITY_READY'
  | 'FOLDER_SELECTION_REQUIRED'
  | 'GENERATING_PROPOSALS'
  | 'PROPOSAL_REVIEW_PENDING'
  | 'CLARIFICATION_REQUIRED'
  | 'DOCUMENT_CONTEXT_READY'
  | 'ERROR';

export type ChatPanelType =
  | 'jira_quality'
  | 'folder_picker'
  | 'proposal_review'
  | 'clarification'
  | 'document_context'
  | 'test_run_review'
  | 'test_case_update_review';

export interface ContextFileAttachment {
  id: number;
  sessionId: number;
  projectId: number;
  userId: number;
  name: string;
  mimeType: string;
  scope: 'session_temp' | 'project_knowledge';
  storedFileKey: string | null;
  contentLength: number;
  promotedKnowledgeDocumentId: number | null;
  createdAt: string;
  updatedAt: string;
}

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'thinking'; data: { text: string; elapsedSeconds: number } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
  | { type: 'flow_state_changed'; data: { state: ChatFlowState; reason?: string; correlationId: string } }
  | { type: 'done'; data: {
      messageId: number;
      references: MessageReference[];
      knowledgeReferences: KnowledgeReference[];
      usedLlmProvider?: string | null;
      usedLlmModelCardLabel?: string | null;
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: FolderOption[];
      pendingTestRun?: PendingTestRunPayload;
      pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
      pendingJiraQuality?: JiraQualityResult;
    }
  }
  | {
      type: 'interrupt';
      data: {
        interruptType: ChatPanelType;
        payload: InterruptPayload | unknown;
        correlationId?: string;
        panelId?: string;
      };
    }
  | { type: 'jira_quality_check'; data: { quality: JiraQualityResult } }
  | { type: 'error'; data: { message: string } };

interface SSEStreamData {
  text?: string;
  elapsedSeconds?: number;
  message?: string;
  messageId?: number;
  references?: MessageReference[];
  knowledgeReferences?: KnowledgeReference[];
  usedLlmProvider?: string | null;
  usedLlmModelCardLabel?: string | null;
  pendingProposals?: PendingProposalsPayload;
  pendingFolderOptions?: FolderOption[];
  pendingTestRun?: PendingTestRunPayload;
  pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
  pendingJiraQuality?: JiraQualityResult;
  payload?: InterruptPayload;
  interruptType?: ChatPanelType;
  quality?: JiraQualityResult;
  state?: ChatFlowState;
  reason?: string;
  correlationId?: string;
  panelType?: ChatPanelType;
  panelId?: string;
}

export async function* streamMessage(
  sessionId: number,
  content: string,
  context?: { testCaseId?: number; pathname?: string },
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const body = { content, ...(context ? { context } : {}) };
  const opts: RequestInit = { method: 'POST', body: JSON.stringify(body), ...(signal ? { signal } : {}) };

  for await (const event of streamSSE<SSEStreamData>(`/ai/sessions/${sessionId}/messages/stream`, opts)) {
    const mapped = mapSSEvent(event.type, event.data);
    if (mapped) yield mapped;
  }
}

export async function* resumeSession(
  sessionId: number,
  decision: 'approved' | 'rejected',
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const opts: RequestInit = { method: 'POST', body: JSON.stringify({ decision }), ...(signal ? { signal } : {}) };

  for await (const event of streamSSE<SSEStreamData>(`/ai/sessions/${sessionId}/resume`, opts)) {
    const mapped = mapSSEInterrupt(event.type, event.data);
    if (mapped) yield mapped;
  }
}

function mapSSEvent(type: string, data: SSEStreamData): StreamEvent | null {
  switch (type) {
    case 'token':
      return { type: 'token', data: { text: data.text ?? '' } };
    case 'thinking':
      return { type: 'thinking', data: { text: data.text ?? '', elapsedSeconds: data.elapsedSeconds ?? 0 } };
    case 'status':
      return { type: 'status', data: { text: data.text ?? '' } };
    case 'clear_tokens':
      return { type: 'clear_tokens', data: {} };
    case 'flow_state_changed':
      return data.state && data.correlationId
        ? { type: 'flow_state_changed', data: { state: data.state, reason: data.reason, correlationId: data.correlationId } }
        : null;
    case 'done':
      return {
        type: 'done',
        data: {
          messageId: data.messageId ?? 0,
          references: data.references ?? [],
          knowledgeReferences: data.knowledgeReferences ?? [],
          usedLlmProvider: data.usedLlmProvider,
          usedLlmModelCardLabel: data.usedLlmModelCardLabel,
          pendingProposals: data.pendingProposals,
          pendingFolderOptions: data.pendingFolderOptions,
          pendingTestRun: data.pendingTestRun,
          pendingTestCaseUpdate: data.pendingTestCaseUpdate,
          pendingJiraQuality: data.pendingJiraQuality,
        },
      };
    case 'interrupt':
      if (!data.payload) return null;
      return {
        type: 'interrupt',
        data: {
          interruptType: data.interruptType ?? inferInterruptType(data.payload),
          payload: data.payload,
          correlationId: data.correlationId,
          panelId: data.panelId,
        },
      };
    case 'jira_quality_check':
      return data.quality
        ? { type: 'jira_quality_check', data: { quality: data.quality } }
        : null;
    case 'error':
      return { type: 'error', data: { message: data.message ?? 'Unknown error' } };
    default:
      return null;
  }
}

function mapSSEInterrupt(type: string, data: SSEStreamData): StreamEvent | null {
  if (type === 'interrupt' && data.payload) {
    return {
      type: 'interrupt',
      data: {
        interruptType: data.interruptType ?? inferInterruptType(data.payload),
        payload: data.payload,
        correlationId: data.correlationId,
        panelId: data.panelId,
      },
    };
  }
  return mapSSEvent(type, data);
}

function inferInterruptType(payload: unknown): ChatPanelType {
  if (payload && typeof payload === 'object') {
    const value = payload as Record<string, unknown>;
    if (Array.isArray(value.proposals)) return 'proposal_review';
    if (typeof value.readiness === 'string' && typeof value.ticketId === 'string') return 'jira_quality';
  }
  return 'clarification';
}

export const aiChatApi = {
  createSession: (projectId: number) =>
    api.post<ApiResponse<ChatSession>>(`/projects/${projectId}/ai/sessions`, {}),

  listSessions: (projectId: number) =>
    api.get<ApiResponse<ChatSession[]>>(`/projects/${projectId}/ai/sessions`),

  getSession: (sessionId: number) =>
    api.get<ApiResponse<SessionWithMessages>>(`/ai/sessions/${sessionId}`),

  deleteSession: (sessionId: number) =>
    api.delete<void>(`/ai/sessions/${sessionId}`),

  patchSession: (sessionId: number, body: { selectedModelCardId: number | null }) =>
    api.patch<ApiResponse<ChatSession>>(`/ai/sessions/${sessionId}`, body),

  listContextFiles: (sessionId: number) =>
    api.get<ApiResponse<ContextFileAttachment[]>>(`/ai/sessions/${sessionId}/context-files`),

  uploadContextFile: (sessionId: number, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<ApiResponse<ContextFileAttachment>>(`/ai/sessions/${sessionId}/context-files`, form);
  },

  promoteContextFile: (sessionId: number, fileId: number, body?: { name?: string; description?: string }) =>
    api.post<ApiResponse<{ contextFile: ContextFileAttachment; knowledgeDocument: unknown }>>(`/ai/sessions/${sessionId}/context-files/${fileId}/promote`, body ?? {}),

  deleteContextFile: (sessionId: number, fileId: number) =>
    api.delete<void>(`/ai/sessions/${sessionId}/context-files/${fileId}`),

  submitFeedback: (messageId: number, rating: 'thumbs_up' | 'thumbs_down') =>
    api.patch<void>(`/ai/messages/${messageId}/feedback`, { rating }),

  regenerateMessage: (messageId: number) =>
    api.post<ApiResponse<{
      reply: string;
      references: MessageReference[];
      knowledgeReferences: KnowledgeReference[];
      messageId: number;
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: FolderOption[];
      pendingTestRun?: PendingTestRunPayload;
      pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
    }>>(`/ai/messages/${messageId}/regenerate`, {}),
};
