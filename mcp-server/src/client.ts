export class BackendClient {
  private readonly baseUrl: string;
  private readonly headers: Record<string, string>;

  constructor(baseUrl: string, auth: { apiKey?: string; token?: string }) {
    this.baseUrl = `${baseUrl.replace(/\/$/, '')}/api/v1`;
    this.headers = { 'Content-Type': 'application/json' };
    if (auth.apiKey) {
      this.headers['x-api-key'] = auth.apiKey;
    } else if (auth.token) {
      this.headers.Authorization = `Bearer ${auth.token}`;
    }
  }

  async get<T>(path: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, { headers: this.headers });
    if (!res.ok) {
      const body = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(`GET ${path} failed (${res.status}): ${body?.message ?? res.statusText}`);
    }
    const json = await res.json() as { data: T };
    return json.data;
  }

  async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(`POST ${path} failed (${res.status}): ${err?.message ?? res.statusText}`);
    }
    const json = await res.json() as { data: T };
    return json.data;
  }

  async patch<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'PATCH',
      headers: this.headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({})) as { message?: string };
      throw new Error(`PATCH ${path} failed (${res.status}): ${err?.message ?? res.statusText}`);
    }
    const json = await res.json() as { data: T };
    return json.data;
  }
}
