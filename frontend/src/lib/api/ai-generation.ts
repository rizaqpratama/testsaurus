import { api } from './client';
import type { ApiResponse } from '@/types';

export interface JiraTicket {
  id: string;
  summary: string;
  acceptanceCriteria: string | null;
  url: string;
}

export interface ProposedTestCase {
  title: string;
  content: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  similarExisting: {
    id: number;
    refId: string;
    title: string;
    similarity: number;
  }[];
}

export const aiGenerationApi = {
  fetchJiraTicket: (projectId: number, ticketId: string) =>
    api.get<ApiResponse<JiraTicket>>(`/projects/${projectId}/jira/tickets/${encodeURIComponent(ticketId)}`),

  generate: (
    projectId: number,
    body: { acText: string; ticketRef?: string; profileId?: number; folderId?: number; modelCardId?: number },
  ) =>
    api.post<ApiResponse<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }>>(`/projects/${projectId}/ai/generate`, body),

  generateFromJira: (projectId: number, ticketId: string, profileId?: number, modelCardId?: number) =>
    api.post<ApiResponse<{ ticket: JiraTicket; proposals: ProposedTestCase[]; suggestedBackground: string | null }>>(
      `/projects/${projectId}/ai/generate-from-jira`,
      { ticketId, ...(profileId ? { profileId } : {}), ...(modelCardId ? { modelCardId } : {}) },
    ),

  generateProfileSuggestion: (
    projectId: number,
    body: { prompt: string; folderId?: number; modelCardId?: number },
  ) =>
    api.post<ApiResponse<string>>(`/projects/${projectId}/ai/generate-profile-suggestion`, body),
};
