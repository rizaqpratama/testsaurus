import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApiError, buildQueryString, getAuthHeaders, setAccessToken, api, streamSSE } from './client';

function expectApiError(err: unknown): ApiError {
  expect(err).toBeInstanceOf(ApiError);
  return err as ApiError;
}

describe('buildQueryString', () => {
  it('returns empty string for empty params', () => {
    expect(buildQueryString({})).toBe('');
  });

  it('omits undefined, null, and empty string values', () => {
    expect(buildQueryString({ a: undefined, b: null, c: '', d: 'keep' })).toBe(
      '?d=keep',
    );
  });

  it('serializes primitive values', () => {
    const qs = buildQueryString({ page: 2, limit: 10, q: 'hello' });
    expect(qs).toContain('page=2');
    expect(qs).toContain('limit=10');
    expect(qs).toContain('q=hello');
  });

  it('serializes arrays by repeating the key', () => {
    const qs = buildQueryString({ tags: ['a', 'b'] });
    expect(qs).toContain('tags=a');
    expect(qs).toContain('tags=b');
  });

  it('JSON-stringifies the metadata filter array instead of repeating the key', () => {
    const metadata = [
      { key: 'env', value: 'prod' },
      { key: 'team', value: 'qa' },
    ];
    const params = new URLSearchParams(buildQueryString({ metadata }).slice(1));

    expect(params.getAll('metadata')).toHaveLength(1);
    expect(JSON.parse(params.get('metadata')!)).toEqual(metadata);
  });

  it('JSON-stringifies a single metadata filter', () => {
    const params = new URLSearchParams(
      buildQueryString({ metadata: [{ key: 'env', value: 'prod' }] }).slice(1),
    );

    expect(JSON.parse(params.get('metadata')!)).toEqual([{ key: 'env', value: 'prod' }]);
  });

  it('converts booleans to strings', () => {
    expect(buildQueryString({ active: true })).toContain('active=true');
  });

  it('converts numbers to strings', () => {
    expect(buildQueryString({ id: 42 })).toContain('id=42');
  });
});

describe('ApiError', () => {
  it('sets status and message', () => {
    const err = new ApiError(404, 'Not found');
    expect(err.status).toBe(404);
    expect(err.message).toBe('Not found');
    expect(err.name).toBe('ApiError');
  });

  it('is an instance of Error', () => {
    const err = new ApiError(500, 'Server error');
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(ApiError);
  });
});

describe('getAuthHeaders / setAccessToken', () => {
  beforeEach(() => {
    setAccessToken('');
  });

  it('returns empty object when no token is set', () => {
    expect(getAuthHeaders()).toEqual({});
  });

  it('returns Authorization header when token is set', () => {
    setAccessToken('test-token');
    expect(getAuthHeaders()).toEqual({ Authorization: 'Bearer test-token' });
  });
});

describe('api.* methods', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    setAccessToken('');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('api.get makes a GET request and returns JSON', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'result' }),
    });

    const result = await api.get('/test');
    expect(result).toEqual({ data: 'result' });
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('http://localhost:3001/api/v1/test');
    expect(init.method).toBeUndefined();
  });

  it('api.post sends JSON body with correct Content-Type', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ data: 'created' }),
    });

    await api.post('/test', { name: 'value' });
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'value' }));
    expect((init.headers as Headers).get('Content-Type')).toBe('application/json');
  });

  it('api.patch sends JSON body', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'updated' }),
    });

    await api.patch('/test', { name: 'new' });
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('PATCH');
    expect(init.body).toBe(JSON.stringify({ name: 'new' }));
  });

  it('api.put sends JSON body', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'replaced' }),
    });

    await api.put('/test', { name: 'new' });
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('PUT');
    expect(init.body).toBe(JSON.stringify({ name: 'new' }));
  });

  it('api.delete sends DELETE request', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => ({}),
    });

    await api.delete('/test');
    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('DELETE');
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 204,
      json: async () => ({}),
    });

    const result = await api.get('/test');
    expect(result).toBeUndefined();
  });

  it('injects Authorization header when token is set', async () => {
    setAccessToken('my-token');
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    await api.get('/test');
    const [, init] = mockFetch.mock.calls[0];
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer my-token');
  });

  it('api.postForm sends FormData without forcing Content-Type', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'ok' }),
    });

    const formData = new FormData();
    await api.postForm('/form', formData);

    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(formData);
    expect((init.headers as Headers).has('Content-Type')).toBe(false);
  });
});

describe('error handling via request', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('throws ApiError with extracted message on 4xx', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({ error: { message: 'Not found' } }),
    });

    const err = expectApiError(await api.get('/missing').catch((e) => e));
    expect(err.status).toBe(404);
    expect(err.message).toBe('Not found');
  });

  it('throws ApiError with extracted message on 5xx', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'Server exploded' } }),
    });

    const err = expectApiError(await api.get('/boom').catch((e) => e));
    expect(err.status).toBe(500);
    expect(err.message).toBe('Server exploded');
  });

  it('joins array error messages', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: ['bad', 'worse'] } }),
    });

    const err = expectApiError(await api.get('/bad').catch((e) => e));
    expect(err.message).toBe('bad, worse');
  });

  it('uses fallback message when error structure is missing', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 418,
      json: async () => ({}),
    });

    const err = expectApiError(await api.get('/teapot').catch((e) => e));
    expect(err.message).toBe('Request failed with status 418');
  });

  it('redirects to /auth/logout on 401', async () => {
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { location: { href: '' } };

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    await api.get('/protected');
    expect((globalThis as any).window.location.href).toBe('/auth/logout');

    (globalThis as any).window = originalWindow;
  });

  it('wraps transport failures in an ApiError', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const err = expectApiError(await api.get('/offline').catch((e) => e));
    expect(err.status).toBe(0);
    expect(err.message).toBe('Network request failed for /offline: Failed to fetch');
  });
});

describe('api.upload', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    setAccessToken('');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends FormData with Authorization header', async () => {
    setAccessToken('token');
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'uploaded' }),
    });

    const formData = new FormData();
    formData.append('file', new File(['hello'], 'test.txt'));
    await api.upload('/upload', formData);

    const [, init] = mockFetch.mock.calls[0];
    expect(init.method).toBe('POST');
    expect(init.body).toBe(formData);
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer token');
    expect((init.headers as Headers).has('Content-Type')).toBe(false);
  });

  it('throws ApiError on upload failure', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 413,
      json: async () => ({ error: { message: 'File too large' } }),
    });

    const err = expectApiError(await api.upload('/upload', new FormData()).catch((e) => e));
    expect(err.status).toBe(413);
    expect(err.message).toBe('File too large');
  });
});

describe('api.download', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    setAccessToken('');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns blob and parses filename from quoted content-disposition', async () => {
    const blob = new Blob(['content']);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name === 'content-disposition' ? 'attachment; filename="report.pdf"' : null),
      },
      blob: async () => blob,
    });

    const result = await api.download('/download');
    expect(result.blob).toBe(blob);
    expect(result.filename).toBe('report.pdf');
  });

  it('returns blob and parses filename from UTF-8 encoded content-disposition', async () => {
    const blob = new Blob(['content']);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name === 'content-disposition' ? "attachment; filename*=UTF-8''r%C3%A9port.pdf" : null),
      },
      blob: async () => blob,
    });

    const result = await api.download('/download');
    expect(result.filename).toBe('réport.pdf');
  });

  it('returns blob and parses filename from plain content-disposition', async () => {
    const blob = new Blob(['content']);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name === 'content-disposition' ? 'attachment; filename=plain.txt' : null),
      },
      blob: async () => blob,
    });

    const result = await api.download('/download');
    expect(result.filename).toBe('plain.txt');
  });

  it('uses backup.zip fallback for backup download paths', async () => {
    const blob = new Blob(['content']);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: { get: () => '' },
      blob: async () => blob,
    });

    const result = await api.download('/projects/1/backups/5/download');
    expect(result.filename).toBe('backup.zip');
  });

  it('uses generic fallback for other paths', async () => {
    const blob = new Blob(['content']);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: { get: () => '' },
      blob: async () => blob,
    });

    const result = await api.download('/other/path');
    expect(result.filename).toBe('download.bin');
  });

  it('throws ApiError on failed download', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'Download failed' } }),
    });

    const err = await api.download('/download').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toBe('Download failed');
  });

  it('redirects to /auth/logout on 401 during download', async () => {
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = { location: { href: '' } };

    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    await expect(api.download('/secret')).rejects.toThrow('Unauthorized');
    expect((globalThis as any).window.location.href).toBe('/auth/logout');

    (globalThis as any).window = originalWindow;
  });
});

describe('streamSSE', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);
    setAccessToken('');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('yields parsed SSE events', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'event: token\ndata: {"text":"hello"}\n\n',
      'event: done\ndata: {"messageId":1}\n\n',
    ];
    let index = 0;

    const mockReader = {
      read: vi.fn().mockImplementation(async () => {
        if (index >= chunks.length) return { done: true, value: undefined };
        return { done: false, value: encoder.encode(chunks[index++]) };
      }),
      releaseLock: vi.fn(),
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: { getReader: () => mockReader },
    });

    const events: { type: string; data: unknown }[] = [];
    for await (const event of streamSSE('/stream', { method: 'POST', body: '{}' })) {
      events.push(event);
    }

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'token', data: { text: 'hello' } });
    expect(events[1]).toEqual({ type: 'done', data: { messageId: 1 } });
  });

  it('unwraps enveloped SSE events', async () => {
    const encoder = new TextEncoder();
    const chunks = [
      'event: token\ndata: {"data":{"text":"hello"},"meta":{"timestamp":"2026-01-01T00:00:00.000Z","eventType":"token"}}\n\n',
      'event: done\ndata: {"data":{"messageId":1},"meta":{"timestamp":"2026-01-01T00:00:00.000Z","eventType":"done"}}\n\n',
    ];
    let index = 0;

    const mockReader = {
      read: vi.fn().mockImplementation(async () => {
        if (index >= chunks.length) return { done: true, value: undefined };
        return { done: false, value: encoder.encode(chunks[index++]) };
      }),
      releaseLock: vi.fn(),
    };

    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      body: { getReader: () => mockReader },
    });

    const events: { type: string; data: unknown }[] = [];
    for await (const event of streamSSE('/stream', { method: 'POST', body: '{}' })) {
      events.push(event);
    }

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'token', data: { text: 'hello' } });
    expect(events[1]).toEqual({ type: 'done', data: { messageId: 1 } });
  });

  it('yields error event on non-ok response', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'Stream error' } }),
    });

    const events: { type: string; data: unknown }[] = [];
    for await (const event of streamSSE('/stream', { method: 'POST', body: '{}' })) {
      events.push(event);
    }

    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({ type: 'error', data: { message: 'Stream error' } });
  });
});
