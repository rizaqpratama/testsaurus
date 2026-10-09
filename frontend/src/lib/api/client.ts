const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

let _accessToken: string | null = null;
export function setAccessToken(token: string) { _accessToken = token; }
export function getAuthHeaders(): Record<string, string> { return _accessToken ? { 'Authorization': `Bearer ${_accessToken}` } : {}; }

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function extractErrorMessage(json: unknown, fallback: string): string {
  const msg = (json as { error?: { message?: string } })?.error?.message;
  if (!msg) return fallback;
  return Array.isArray(msg) ? msg.join(', ') : String(msg);
}

function defaultHeaders(): Record<string, string> {
  return getAuthHeaders();
}

async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has('Authorization') && _accessToken) {
    headers.set('Authorization', `Bearer ${_accessToken}`);
  }
  const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      headers,
      ...options,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown network error';
    throw new ApiError(0, `Network request failed for ${path}: ${message}`);
  }

  if (res.status === 204) return undefined as T;

  const json = await res.json();

  if (!res.ok) {
    if (res.status === 401) {
      window.location.href = '/auth/logout';
      return undefined as T;
    }
    throw new ApiError(res.status, extractErrorMessage(json, `Request failed with status ${res.status}`));
  }

  return json;
}

export function buildQueryString(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    // `metadata` is a list of {key, value} pairs, so it must be checked before
    // the array branch below — repeating the key would stringify each pair to
    // "[object Object]". The backend DTO parses this JSON back into an array.
    if (k === 'metadata' && typeof v === 'object') {
      qs.set(k, JSON.stringify(v));
    } else if (Array.isArray(v)) {
      v.forEach((item) => qs.append(k, item));
    } else {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

interface SSEEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
  error?: string;
}

export async function* streamSSE<T>(path: string, options: RequestInit): AsyncGenerator<{ type: string; data: T }> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { ...defaultHeaders(), 'Content-Type': 'application/json' },
    ...options,
  });

  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}));
    const message = extractErrorMessage(json, `Request failed with status ${res.status}`);
    yield { type: 'error', data: { message } as unknown as T };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        if (!part.trim()) continue;
        const event = parseSSEEvent<T>(part);
        if (event) yield event;
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (buffer.trim()) {
    const event = parseSSEEvent<T>(buffer);
    if (event) yield event;
  }
}

function parseSSEEvent<T>(raw: string): { type: string; data: T } | null {
  let type = 'message';
  let dataStr = '';
  for (const line of raw.split('\n')) {
    if (line.startsWith('event: ')) type = line.slice(7).trim();
    else if (line.startsWith('data: ')) dataStr = line.slice(6).trim();
  }
  if (!dataStr) return null;
  try {
    const parsed = JSON.parse(dataStr) as T | SSEEnvelope<T>;
    // M4 backend streams now envelope every event payload in { data, meta, error }.
    // Keep backward compatibility with legacy non-enveloped payloads.
    if (parsed && typeof parsed === 'object' && 'data' in parsed) {
      return { type, data: (parsed as SSEEnvelope<T>).data };
    }
    return { type, data: parsed as T };
  } catch {
    return null;
  }
}

export const api = {
  get: <T>(path: string, options?: Pick<RequestInit, 'signal'>) => request<T>(path, options),
  post: <T>(path: string, body: unknown, options?: Pick<RequestInit, 'signal'>) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body), ...options }),
  postForm: <T>(path: string, body: FormData) =>
    request<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: async <T>(path: string, formData: FormData): Promise<T> => {
    const headers = new Headers(getAuthHeaders());
    const res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new ApiError(res.status, extractErrorMessage(json, `Upload failed with status ${res.status}`));
    }
    return res.json();
  },
download: async (path: string) => {
    const headers = new Headers(getAuthHeaders());
    const res = await fetch(`${BASE_URL}${path}`, { headers });
    if (!res.ok) {
      if (res.status === 401) {
        window.location.href = '/auth/logout';
        throw new ApiError(401, 'Unauthorized');
      }
      let message = `Request failed with status ${res.status}`;
      try {
        const json = await res.json();
        message = extractErrorMessage(json, message);
      } catch {
        // ignore non-json error responses
      }
      throw new ApiError(res.status, message);
    }
    const contentDisposition = res.headers.get('content-disposition') || '';
    const filenameStarMatch = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
    const filenameQuotedMatch = contentDisposition.match(/filename\s*=\s*"([^"]+)"/i);
    const filenamePlainMatch = contentDisposition.match(/filename\s*=\s*([^;]+)/i);
    const parsedName = filenameStarMatch?.[1]
      ? decodeURIComponent(filenameStarMatch[1])
      : filenameQuotedMatch?.[1] ?? filenamePlainMatch?.[1]?.trim();
    const fallbackName = path.includes('/backups/') && path.endsWith('/download')
      ? 'backup.zip'
      : 'download.bin';
    const filename = parsedName && parsedName.length > 0 ? parsedName : fallbackName;
    return {
      blob: await res.blob(),
      filename,
    };
  },
};
