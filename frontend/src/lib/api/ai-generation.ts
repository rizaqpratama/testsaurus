import { api } from './client';
import type { ApiResponse } from '@/types';
import { workflowsApi } from './workflows';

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

  generate: async (
    projectId: number,
    body: { acText: string; ticketRef?: string; profileId?: number; folderId?: number; modelCardId?: number },
  ) => {
    const res = await workflowsApi.run<typeof body, { proposals: ProposedTestCase[]; suggestedBackground: string | null }>({
      workflowType: 'test_case_generation',
      entrypoint: 'page:ai_generate',
      projectId,
      input: body,
    });
    if (!res.data.result) throw new Error(res.data.error ?? 'Workflow execution failed');
    return { data: res.data.result, meta: res.meta } as ApiResponse<{ proposals: ProposedTestCase[]; suggestedBackground: string | null }>;
  },

  generateFromJira: async (projectId: number, ticketId: string, profileId?: number, modelCardId?: number) => {
    const input = { ticketId, ...(profileId ? { profileId } : {}), ...(modelCardId ? { modelCardId } : {}) };
    const res = await workflowsApi.run<typeof input, { ticket: JiraTicket; proposals: ProposedTestCase[]; suggestedBackground: string | null }>({
      workflowType: 'jira_generation',
      entrypoint: 'page:jira_generation',
      projectId,
      input,
    });
    if (!res.data.result) throw new Error(res.data.error ?? 'Workflow execution failed');
    return { data: res.data.result, meta: res.meta } as ApiResponse<{ ticket: JiraTicket; proposals: ProposedTestCase[]; suggestedBackground: string | null }>;
  },

  generateProfileSuggestion: (
    projectId: number,
    body: { prompt: string; folderId?: number; modelCardId?: number },
  ) =>
    api.post<ApiResponse<string>>(`/projects/${projectId}/ai/generate-profile-suggestion`, body),
};
