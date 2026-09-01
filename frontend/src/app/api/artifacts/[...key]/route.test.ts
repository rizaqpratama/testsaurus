import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const getSession = vi.fn();
const getAccessToken = vi.fn();

vi.mock('@/lib/auth0', () => ({
  auth0: {
    getSession: (...args: unknown[]) => getSession(...args),
    getAccessToken: (...args: unknown[]) => getAccessToken(...args),
  },
}));

const { GET } = await import('./route');

beforeEach(() => {
  getSession.mockReset().mockResolvedValue({ user: { sub: 'auth0|1' } });
  getAccessToken.mockReset().mockResolvedValue({ token: 'test-token' });
  vi.stubGlobal('fetch', vi.fn());
});

const request = (path = 'http://localhost:3000/api/artifacts/artifacts/abc.png') => new NextRequest(path);
const params = (key: string[]) => ({ params: Promise.resolve({ key }) });

/**
 * Issue #96 (pen test finding #3). The API is a separate origin, so a bearer
 * token cannot ride along on an <img src> or an <a download>. This handler is
 * same-origin, so the Auth0 session cookie reaches it, and it makes the
 * authenticated call on the browser's behalf.
 */
describe('GET /api/artifacts/[...key]', () => {
  it('refuses an unauthenticated request without calling the API', async () => {
    getSession.mockResolvedValue(null);

    const response = await GET(request(), params(['artifacts', 'abc.png']));

    expect(response.status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('calls the API for the whole key with the user bearer token', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('bytes', { status: 200 }));

    await GET(request(), params(['artifacts', 'abc.png']));

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    // The key is a path, not a segment: dropping or re-encoding the slash asks
    // the API for an object that does not exist.
    expect(url).toContain('/uploads/artifacts/abc.png');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-token');
  });

  it('hands back what the API returned, headers and status alike', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response('bytes', {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': 'inline; filename="abc.png"',
          'Content-Length': '5',
        },
      }),
    );

    const response = await GET(request(), params(['artifacts', 'abc.png']));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-disposition')).toBe('inline; filename="abc.png"');
    expect(await response.text()).toBe('bytes');
  });

  it('passes a refusal straight through rather than turning it into a 500', async () => {
    // A non-member gets 403 from the API. Masking that would hide exactly the
    // behaviour this issue is about.
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 403 }));

    const response = await GET(request(), params(['artifacts', 'abc.png']));

    expect(response.status).toBe(403);
  });
});
