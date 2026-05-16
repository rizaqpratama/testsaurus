import { describe, it, expect, vi, beforeEach } from 'vitest';
import { llmModelCardsApi, adminLlmModelCardsApi } from './llm-model-cards';

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
    put: vi.fn(),
  },
}));

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('llmModelCardsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getCatalog calls GET /ai/llm-model-cards', () => {
    llmModelCardsApi.getCatalog();
    expect(mockApi.get).toHaveBeenCalledWith('/ai/llm-model-cards');
  });

  it('listMyCards calls GET /users/me/llm-model-cards', () => {
    llmModelCardsApi.listMyCards();
    expect(mockApi.get).toHaveBeenCalledWith('/users/me/llm-model-cards');
  });

  it('createMyCard calls POST /users/me/llm-model-cards', () => {
    llmModelCardsApi.createMyCard({ displayName: 'My Model', provider: 'openai', model: 'gpt-4', secret: { apiKey: 'key' } });
    expect(mockApi.post).toHaveBeenCalledWith('/users/me/llm-model-cards', { displayName: 'My Model', provider: 'openai', model: 'gpt-4', secret: { apiKey: 'key' } });
  });

  it('updateMyCard calls PATCH /users/me/llm-model-cards/:id', () => {
    llmModelCardsApi.updateMyCard(5, { displayName: 'Updated', temperature: 0.5 });
    expect(mockApi.patch).toHaveBeenCalledWith('/users/me/llm-model-cards/5', { displayName: 'Updated', temperature: 0.5 });
  });

  it('deleteMyCard calls DELETE /users/me/llm-model-cards/:id', () => {
    llmModelCardsApi.deleteMyCard(3);
    expect(mockApi.delete).toHaveBeenCalledWith('/users/me/llm-model-cards/3');
  });
});

describe('adminLlmModelCardsApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('list calls GET /admin/llm-model-cards', () => {
    adminLlmModelCardsApi.list();
    expect(mockApi.get).toHaveBeenCalledWith('/admin/llm-model-cards');
  });

  it('create calls POST /admin/llm-model-cards', () => {
    adminLlmModelCardsApi.create({ displayName: 'Admin Model', provider: 'anthropic', model: 'claude-3', secret: { apiKey: 'key' } });
    expect(mockApi.post).toHaveBeenCalledWith('/admin/llm-model-cards', { displayName: 'Admin Model', provider: 'anthropic', model: 'claude-3', secret: { apiKey: 'key' } });
  });

  it('update calls PATCH /admin/llm-model-cards/:id', () => {
    adminLlmModelCardsApi.update(7, { enabled: false });
    expect(mockApi.patch).toHaveBeenCalledWith('/admin/llm-model-cards/7', { enabled: false });
  });

  it('remove calls DELETE /admin/llm-model-cards/:id', () => {
    adminLlmModelCardsApi.remove(9);
    expect(mockApi.delete).toHaveBeenCalledWith('/admin/llm-model-cards/9');
  });

  it('setPlatformDefault calls PUT /admin/llm-platform-settings', () => {
    adminLlmModelCardsApi.setPlatformDefault(5);
    expect(mockApi.put).toHaveBeenCalledWith('/admin/llm-platform-settings', { defaultSystemModelCardId: 5 });
  });
});