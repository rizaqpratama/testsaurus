import { api } from './client';
import type { ApiResponse } from '@/types';

export interface MessageReference {
  id: number;
  refId: string;
  title: string;
  similarity?: number;
}

export interface ChatSession {
  id: number;
  projectId: number;
  title: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  references: MessageReference[] | null;
  createdAt: string;
}

export interface SessionWithMessages extends ChatSession {
  messages: ChatMessage[];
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

  sendMessage: (
    sessionId: number,
    content: string,
    context?: { testCaseId?: number },
  ) =>
    api.post<ApiResponse<{ reply: string; references: MessageReference[]; messageId: number }>>(
      `/ai/sessions/${sessionId}/messages`,
      { content, ...(context ? { context } : {}) },
    ),
};
