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

function defaultHeaders(): Record<string, string> {
  const headers: Record<string, string> = { ...getAuthHeaders() };
  return headers;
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
  const res = await fetch(`${BASE_URL}${path}`, {
    headers,
    ...options,
  });

  if (res.status === 204) return undefined as T;

  const json = await res.json();

  if (!res.ok) {
    if (res.status === 401) {
      window.location.href = '/auth/logout';
      return undefined as T;
    }
    const message = json?.error?.message || `Request failed with status ${res.status}`;
    throw new ApiError(res.status, Array.isArray(message) ? message.join(', ') : message);
  }

  return json;
}

export function buildQueryString(params: Record<string, unknown>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      v.forEach((item) => qs.append(k, item));
    } else if (k === 'metadata' && typeof v === 'object') {
      qs.set(k, JSON.stringify(v));
    } else {
      qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function* streamSSE<T>(path: string, options: RequestInit): AsyncGenerator<{ type: string; data: T }> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { ...defaultHeaders(), 'Content-Type': 'application/json' },
    ...options,
  });

  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => ({}));
    const message = (json as Record<string, unknown>)?.error
      ? ((json as Record<string, unknown>)?.error as Record<string, unknown>)?.message as string
      : `Request failed with status ${res.status}`;
    yield { type: 'error', data: { message } as unknown as T };
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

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
    return { type, data: JSON.parse(dataStr) as T };
  } catch {
    return null;
  }
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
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
      const message = (json as Record<string, unknown>)?.error
        ? ((json as Record<string, unknown>)?.error as Record<string, unknown>)?.message as string
        : `Upload failed with status ${res.status}`;
      throw new ApiError(res.status, Array.isArray(message) ? message.join(', ') : message);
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
        message = json?.error?.message || message;
      } catch {
        // ignore non-json error responses
      }
      throw new ApiError(res.status, Array.isArray(message) ? message.join(', ') : message);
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