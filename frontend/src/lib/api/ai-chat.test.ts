import { describe, it, expect, vi, beforeEach } from 'vitest';
import { aiChatApi, streamMessage, resumeSession } from './ai-chat';

const { mockApi, mockStreamSSE } = vi.hoisted(() => {
  return {
    mockApi: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
    mockStreamSSE: vi.fn(),
  };
});

vi.mock('./client', () => ({
  api: mockApi,
  getAuthHeaders: vi.fn(),
  streamSSE: mockStreamSSE,
  setAccessToken: vi.fn(),
  buildQueryString: vi.fn(),
}));

describe('aiChatApi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('createSession calls POST /projects/:id/ai/sessions', () => {
    aiChatApi.createSession(42);
    expect(mockApi.post).toHaveBeenCalledWith('/projects/42/ai/sessions', {});
  });

  it('listSessions calls GET /projects/:id/ai/sessions', () => {
    aiChatApi.listSessions(42);
    expect(mockApi.get).toHaveBeenCalledWith('/projects/42/ai/sessions');
  });

  it('getSession calls GET /ai/sessions/:id', () => {
    aiChatApi.getSession(10);
    expect(mockApi.get).toHaveBeenCalledWith('/ai/sessions/10');
  });

  it('deleteSession calls DELETE /ai/sessions/:id', () => {
    aiChatApi.deleteSession(5);
    expect(mockApi.delete).toHaveBeenCalledWith('/ai/sessions/5');
  });

  it('patchSession calls PATCH with selectedModelCardId', () => {
    aiChatApi.patchSession(3, { selectedModelCardId: 7 });
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/sessions/3', { selectedModelCardId: 7 });
  });

  it('sendMessage calls POST with content', () => {
    aiChatApi.sendMessage(1, 'hello world');
    expect(mockApi.post).toHaveBeenCalledWith('/ai/sessions/1/messages', {
      content: 'hello world',
    });
  });

  it('sendMessage includes context when provided', () => {
    aiChatApi.sendMessage(1, 'hello', { testCaseId: 5 });
    expect(mockApi.post).toHaveBeenCalledWith('/ai/sessions/1/messages', {
      content: 'hello',
      context: { testCaseId: 5 },
    });
  });

  it('submitFeedback calls PATCH /ai/messages/:id/feedback', () => {
    aiChatApi.submitFeedback(12, 'thumbs_up');
    expect(mockApi.patch).toHaveBeenCalledWith('/ai/messages/12/feedback', { rating: 'thumbs_up' });
  });

  it('regenerateMessage calls POST /ai/messages/:id/regenerate', () => {
    aiChatApi.regenerateMessage(7);
    expect(mockApi.post).toHaveBeenCalledWith('/ai/messages/7/regenerate', {});
  });
});

describe('streamMessage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls streamSSE with correct path and body', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());

    const iter = streamMessage(1, 'hello');
    await iter.next();

    expect(mockStreamSSE).toHaveBeenCalledOnce();
    const [path, opts] = mockStreamSSE.mock.calls[0];
    expect(path).toBe('/ai/sessions/1/messages/stream');
    expect(opts.method).toBe('POST');
    const body = JSON.parse(opts.body as string);
    expect(body).toEqual({ content: 'hello' });
  });

  it('includes context in body when provided', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());

    const iter = streamMessage(1, 'hello', { testCaseId: 5, pathname: '/test' });
    await iter.next();

    const body = JSON.parse(mockStreamSSE.mock.calls[0][1].body as string);
    expect(body).toEqual({ content: 'hello', context: { testCaseId: 5, pathname: '/test' } });
  });
});

describe('resumeSession', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls streamSSE with approved decision', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());

    const iter = resumeSession(1, 'approved');
    await iter.next();

    const body = JSON.parse(mockStreamSSE.mock.calls[0][1].body as string);
    expect(body).toEqual({ decision: 'approved' });
  });

  it('calls streamSSE with rejected decision', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());

    const iter = resumeSession(1, 'rejected');
    await iter.next();

    const body = JSON.parse(mockStreamSSE.mock.calls[0][1].body as string);
    expect(body).toEqual({ decision: 'rejected' });
  });
});