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

vi.mock('./client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client')>();
  return {
    ...actual,
    api: mockApi,
    getAuthHeaders: vi.fn(),
    streamSSE: mockStreamSSE,
    setAccessToken: vi.fn(),
  };
});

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

  it('passes abort signal when provided', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());
    const controller = new AbortController();
    const iter = streamMessage(1, 'hello', undefined, controller.signal);
    await iter.next();
    expect(mockStreamSSE.mock.calls[0][1].signal).toBe(controller.signal);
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

  it('passes abort signal for resume when provided', async () => {
    mockStreamSSE.mockReturnValueOnce((async function* () {})());
    const controller = new AbortController();
    const iter = resumeSession(1, 'approved', controller.signal);
    await iter.next();
    expect(mockStreamSSE.mock.calls[0][1].signal).toBe(controller.signal);
  });
});

describe('streamMessage event mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps token events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'token', data: { text: 'hello' } };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'token', data: { text: 'hello' } });
    expect(result.done).toBe(false);
  });

  it('defaults token text to empty string when missing', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'token', data: {} };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'token', data: { text: '' } });
  });

  it('maps status events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'status', data: { text: 'Thinking...' } };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'status', data: { text: 'Thinking...' } });
  });

  it('defaults status text to empty string when missing', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'status', data: {} };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'status', data: { text: '' } });
  });

  it('maps clear_tokens events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'clear_tokens', data: {} };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'clear_tokens', data: {} });
  });

  it('maps done events with all fields', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield {
        type: 'done',
        data: {
          messageId: 42,
          references: [{ id: 1, refId: 'TC-1', title: 'Test 1' }],
          knowledgeReferences: [{ id: 2, name: 'Doc' }],
          pendingProposals: { proposals: [], folderId: 1, folderName: 'F' },
        },
      };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'done',
      data: {
        messageId: 42,
        references: [{ id: 1, refId: 'TC-1', title: 'Test 1' }],
        knowledgeReferences: [{ id: 2, name: 'Doc' }],
        pendingProposals: { proposals: [], folderId: 1, folderName: 'F' },
        pendingFolderOptions: undefined,
        pendingTestRun: undefined,
        pendingTestCaseUpdate: undefined,
      },
    });
  });

  it('defaults done event fields when missing', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'done', data: {} };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'done',
      data: {
        messageId: 0,
        references: [],
        knowledgeReferences: [],
        pendingProposals: undefined,
        pendingFolderOptions: undefined,
        pendingTestRun: undefined,
        pendingTestCaseUpdate: undefined,
      },
    });
  });

  it('maps interrupt events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield {
        type: 'interrupt',
        data: { payload: { proposals: [], folderId: 1, folderName: 'F' } },
      };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'interrupt',
      data: { interruptType: 'proposal_review', payload: { proposals: [], folderId: 1, folderName: 'F' }, correlationId: undefined, panelId: undefined },
    });
  });

  it('prefers interruptType and panel metadata when provided', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield {
        type: 'interrupt',
        data: {
          interruptType: 'jira_quality',
          correlationId: 'chat-1-1',
          panelId: 'jira-quality-1',
          payload: { readiness: 'NOT_READY', ticketId: 'PROJ-1' },
        },
      };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'interrupt',
      data: {
        interruptType: 'jira_quality',
        correlationId: 'chat-1-1',
        panelId: 'jira-quality-1',
        payload: { readiness: 'NOT_READY', ticketId: 'PROJ-1' },
      },
    });
  });

  it('filters out null interrupts without payload', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'interrupt', data: {} };
      yield { type: 'done', data: { messageId: 1 } };
    }());

    const events = [];
    for await (const event of streamMessage(1, 'hi')) {
      events.push(event);
    }
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('done');
  });

  it('maps error events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'error', data: { message: 'Something broke' } };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'error', data: { message: 'Something broke' } });
  });

  it('defaults error message to Unknown error when missing', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'error', data: {} };
    }());

    const iter = streamMessage(1, 'hi');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'error', data: { message: 'Unknown error' } });
  });

  it('filters unknown event types', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'unknown', data: { foo: 'bar' } };
      yield { type: 'done', data: { messageId: 1 } };
    }());

    const events = [];
    for await (const event of streamMessage(1, 'hi')) {
      events.push(event);
    }
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('done');
  });
});

describe('resumeSession event mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps interrupt events through resumeSession', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield {
        type: 'interrupt',
        data: { payload: { proposals: [], folderId: 1, folderName: 'F' } },
      };
    }());

    const iter = resumeSession(1, 'approved');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'interrupt',
      data: { interruptType: 'proposal_review', payload: { proposals: [], folderId: 1, folderName: 'F' }, correlationId: undefined, panelId: undefined },
    });
  });

  it('falls back to mapSSEvent for non-interrupt events', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'done', data: { messageId: 1 } };
    }());

    const iter = resumeSession(1, 'approved');
    const result = await iter.next();
    expect(result.value).toEqual({
      type: 'done',
      data: { messageId: 1, references: [], knowledgeReferences: [] },
    });
  });

  it('maps error events through resumeSession', async () => {
    mockStreamSSE.mockReturnValueOnce(async function* () {
      yield { type: 'error', data: { message: 'Failed' } };
    }());

    const iter = resumeSession(1, 'rejected');
    const result = await iter.next();
    expect(result.value).toEqual({ type: 'error', data: { message: 'Failed' } });
  });
});
