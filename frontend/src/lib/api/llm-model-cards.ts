import { api } from './client';
import type { ApiResponse } from '@/types';
import type {
  ListProviderModelsPayload,
  LlmModelCardCatalogResponse,
  LlmModelCardPublic,
  LlmModelOption,
  LlmProviderId,
} from '@/types';

export const llmModelCardsApi = {
  getCatalog: () => api.get<ApiResponse<LlmModelCardCatalogResponse>>('/ai/llm-model-cards'),

  /**
   * Live model list for the picker. POST because the body may carry an API key the
   * user has typed but not saved.
   */
  listProviderModels: (body: ListProviderModelsPayload) =>
    api.post<ApiResponse<LlmModelOption[]>>('/ai/llm-model-cards/available-models', body),

  listMyCards: () => api.get<ApiResponse<LlmModelCardPublic[]>>('/users/me/llm-model-cards'),

  createMyCard: (body: {
    displayName: string;
    provider: LlmProviderId;
    model: string;
    temperature?: number;
    maxOutputTokens?: number;
    supportsChatTools?: boolean;
    secret: { apiKey: string };
  }) => api.post<ApiResponse<LlmModelCardPublic>>('/users/me/llm-model-cards', body),

  updateMyCard: (
    id: number,
    body: Partial<{
      displayName: string;
      provider: LlmProviderId;
      model: string;
      temperature: number | null;
      maxOutputTokens: number | null;
      supportsChatTools: boolean;
      secret: { apiKey: string };
    }>,
  ) => api.patch<ApiResponse<LlmModelCardPublic>>(`/users/me/llm-model-cards/${id}`, body),

  deleteMyCard: (id: number) => api.delete<void>(`/users/me/llm-model-cards/${id}`),
};

export const adminLlmModelCardsApi = {
  list: () => api.get<ApiResponse<LlmModelCardPublic[]>>('/admin/llm-model-cards'),

  create: (body: {
    displayName: string;
    provider: LlmProviderId;
    model: string;
    temperature?: number;
    maxOutputTokens?: number;
    enabled?: boolean;
    supportsChatTools?: boolean;
    secret?: { apiKey: string };
  }) => api.post<ApiResponse<LlmModelCardPublic>>('/admin/llm-model-cards', body),

  update: (
    id: number,
    body: Partial<{
      displayName: string;
      provider: LlmProviderId;
      model: string;
      temperature: number | null;
      maxOutputTokens: number | null;
      enabled: boolean;
      supportsChatTools: boolean;
      secret: { apiKey: string };
      clearCredentials: boolean;
    }>,
  ) => api.patch<ApiResponse<LlmModelCardPublic>>(`/admin/llm-model-cards/${id}`, body),

  remove: (id: number) => api.delete<void>(`/admin/llm-model-cards/${id}`),

  setPlatformDefault: (defaultSystemModelCardId: number) =>
    api.put<ApiResponse<{ id: number; defaultSystemModelCardId: number | null }>>('/admin/llm-platform-settings', {
      defaultSystemModelCardId,
    }),
};
