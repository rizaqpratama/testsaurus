const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

let _accessToken: string | null = null;
export function setAccessToken(token: string) { _accessToken = token; }
export function getAuthHeaders(): Record<string, string> { return _accessToken ? { 'Authorization': `Bearer ${_accessToken}` } : {}; }

class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const authHeader: Record<string, string> = _accessToken ? { 'Authorization': `Bearer ${_accessToken}` } : {};
  const headers = new Headers(options?.headers);
  if (!headers.has('Authorization') && authHeader.Authorization) {
    headers.set('Authorization', authHeader.Authorization);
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
  download: async (path: string) => {
    const authHeader: Record<string, string> = _accessToken ? { 'Authorization': `Bearer ${_accessToken}` } : {};
    const res = await fetch(`${BASE_URL}${path}`, { headers: authHeader });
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

export { ApiError };
