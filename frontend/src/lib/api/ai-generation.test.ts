import { describe, it, expect, vi, beforeEach } from 'vitest';
import { aiGenerationApi } from './ai-generation';

const { mockApi } = vi.hoisted(() => {
  return {
    mockApi: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
  };
});

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: vi.fn(),
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('aiGenerationApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetchJiraTicket calls GET /projects/:id/jira/tickets/:ticketId', () => {
    aiGenerationApi.fetchJiraTicket(1, 'PROJ-123');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/jira/tickets/PROJ-123');
  });

  it('fetchJiraTicket encodes special characters in ticketId', () => {
    aiGenerationApi.fetchJiraTicket(1, 'PROJ-456?foo=bar');
    expect(mockApi.get).toHaveBeenCalledWith('/projects/1/jira/tickets/PROJ-456%3Ffoo%3Dbar');
  });

  it('generate calls POST /projects/:id/ai/generate with acText', () => {
    aiGenerationApi.generate(1, { acText: 'Given a user is logged in' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate', { acText: 'Given a user is logged in' });
  });

  it('generate passes optional ticketRef, profileId, folderId, modelCardId', () => {
    aiGenerationApi.generate(1, { acText: 'test', ticketRef: 'PROJ-1', profileId: 5, folderId: 2, modelCardId: 3 });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate', {
      acText: 'test',
      ticketRef: 'PROJ-1',
      profileId: 5,
      folderId: 2,
      modelCardId: 3,
    });
  });

  it('generate omits optional fields when not provided', () => {
    aiGenerationApi.generate(1, { acText: 'test' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate', { acText: 'test' });
  });

  it('generateFromJira calls POST /projects/:id/ai/generate-from-jira', () => {
    aiGenerationApi.generateFromJira(1, 'PROJ-123');
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate-from-jira', {
      ticketId: 'PROJ-123',
    });
  });

  it('generateFromJira passes profileId when provided', () => {
    aiGenerationApi.generateFromJira(1, 'PROJ-123', 7);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate-from-jira', {
      ticketId: 'PROJ-123',
      profileId: 7,
    });
  });

  it('generateFromJira passes modelCardId when provided', () => {
    aiGenerationApi.generateFromJira(1, 'PROJ-123', undefined, 9);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate-from-jira', {
      ticketId: 'PROJ-123',
      modelCardId: 9,
    });
  });

  it('generateFromJira omits profileId when not provided', () => {
    aiGenerationApi.generateFromJira(1, 'PROJ-123', undefined, 9);
    const callArgs = mockApi.post.mock.calls[0][1];
    expect(callArgs.profileId).toBeUndefined();
  });

  it('generateProfileSuggestion calls POST /projects/:id/ai/generate-profile-suggestion', () => {
    aiGenerationApi.generateProfileSuggestion(1, { prompt: 'suggest a profile' });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate-profile-suggestion', {
      prompt: 'suggest a profile',
    });
  });

  it('generateProfileSuggestion passes optional folderId and modelCardId', () => {
    aiGenerationApi.generateProfileSuggestion(1, { prompt: 'test', folderId: 4, modelCardId: 6 });
    expect(mockApi.post).toHaveBeenCalledWith('/projects/1/ai/generate-profile-suggestion', {
      prompt: 'test',
      folderId: 4,
      modelCardId: 6,
    });
  });
});