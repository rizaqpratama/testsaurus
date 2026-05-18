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

export type StreamEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'status'; data: { text: string } }
  | { type: 'clear_tokens'; data: Record<string, never> }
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
  | { type: 'interrupt'; data: { payload: InterruptPayload } }
  | { type: 'jira_quality_check'; data: { quality: JiraQualityResult } }
  | { type: 'error'; data: { message: string } };

interface SSEStreamData {
  text?: string;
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
  quality?: JiraQualityResult;
}

export async function* streamMessage(
  sessionId: number,
  content: string,
  context?: { testCaseId?: number; pathname?: string },
): AsyncGenerator<StreamEvent> {
  const body = { content, ...(context ? { context } : {}) };
  const opts: RequestInit = { method: 'POST', body: JSON.stringify(body) };

  for await (const event of streamSSE<SSEStreamData>(`/ai/sessions/${sessionId}/messages/stream`, opts)) {
    const mapped = mapSSEvent(event.type, event.data);
    if (mapped) yield mapped;
  }
}

export async function* resumeSession(
  sessionId: number,
  decision: 'approved' | 'rejected',
): AsyncGenerator<StreamEvent> {
  const opts: RequestInit = { method: 'POST', body: JSON.stringify({ decision }) };

  for await (const event of streamSSE<SSEStreamData>(`/ai/sessions/${sessionId}/resume`, opts)) {
    const mapped = mapSSEInterrupt(event.type, event.data);
    if (mapped) yield mapped;
  }
}

function mapSSEvent(type: string, data: SSEStreamData): StreamEvent | null {
  switch (type) {
    case 'token':
      return { type: 'token', data: { text: data.text ?? '' } };
    case 'status':
      return { type: 'status', data: { text: data.text ?? '' } };
    case 'clear_tokens':
      return { type: 'clear_tokens', data: {} };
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
      return data.payload
        ? { type: 'interrupt', data: { payload: data.payload } }
        : null;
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
    return { type: 'interrupt', data: { payload: data.payload } };
  }
  return mapSSEvent(type, data);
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

  sendMessage: (
    sessionId: number,
    content: string,
    context?: { testCaseId?: number; pathname?: string },
  ) =>
    api.post<ApiResponse<{
      reply: string;
      references: MessageReference[];
      knowledgeReferences: KnowledgeReference[];
      messageId: number;
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: FolderOption[];
      pendingTestRun?: PendingTestRunPayload;
      pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
    }>>(
      `/ai/sessions/${sessionId}/messages`,
      { content, ...(context ? { context } : {}) },
    ),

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
