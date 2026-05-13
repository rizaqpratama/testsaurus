import { api, getAuthHeaders } from './client';
import type { ApiResponse } from '@/types';
import type { ProposedTestCase } from './ai-generation';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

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
      pendingProposals?: PendingProposalsPayload;
      pendingFolderOptions?: FolderOption[];
      pendingTestRun?: PendingTestRunPayload;
      pendingTestCaseUpdate?: PendingTestCaseUpdatePayload;
    }
  }
  | { type: 'interrupt'; data: { payload: PendingProposalsPayload } }
  | { type: 'error'; data: { message: string } };

function parseSSEEvent(raw: string): StreamEvent | null {
  let type = 'message';
  let dataStr = '';
  for (const line of raw.split('\n')) {
    if (line.startsWith('event: ')) type = line.slice(7).trim();
    else if (line.startsWith('data: ')) dataStr = line.slice(6).trim();
  }
  if (!dataStr) return null;
  try {
    return { type, data: JSON.parse(dataStr) } as StreamEvent;
  } catch {
    return null;
  }
}

export async function* streamMessage(
  sessionId: number,
  content: string,
  context?: { testCaseId?: number; pathname?: string },
): AsyncGenerator<StreamEvent> {
  const res = await fetch(`${BASE_URL}/ai/sessions/${sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ content, ...(context ? { context } : {}) }),
  });

  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}));
    const message = (json as any)?.error?.message ?? `Request failed with status ${res.status}`;
    yield { type: 'error', data: { message } };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const part of parts) {
      if (!part.trim()) continue;
      const event = parseSSEEvent(part);
      if (event) yield event;
    }
  }

  if (buffer.trim()) {
    const event = parseSSEEvent(buffer);
    if (event) yield event;
  }
}

export async function* resumeSession(
  sessionId: number,
  decision: 'approved' | 'rejected',
): AsyncGenerator<StreamEvent> {
  const res = await fetch(`${BASE_URL}/ai/sessions/${sessionId}/resume`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ decision }),
  });

  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}));
    const message = (json as any)?.error?.message ?? `Resume failed with status ${res.status}`;
    yield { type: 'error', data: { message } };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) {
      if (!part.trim()) continue;
      const event = parseSSEEvent(part);
      if (event) yield event;
    }
  }
  if (buffer.trim()) {
    const event = parseSSEEvent(buffer);
    if (event) yield event;
  }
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
