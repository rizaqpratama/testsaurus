import { api } from './client';
import type { ApiResponse } from '@/types';
import type { ProposedTestCase } from './ai-generation';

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
