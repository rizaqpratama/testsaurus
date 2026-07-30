import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

function requestWithCookies(cookies: Record<string, string>) {
  const request = new NextRequest('https://app.example.com/auth/reset');
  for (const [name, value] of Object.entries(cookies)) {
    request.cookies.set(name, value);
  }
  return request;
}

describe('GET /auth/reset', () => {
  it('redirects to the logout route so the Auth0 session is dropped too', async () => {
    const res = await GET(requestWithCookies({}));

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.example.com/auth/logout');
  });

  it('expires session, chunked session, transaction, and legacy cookies', async () => {
    const res = await GET(
      requestWithCookies({
        __session: 'a',
        __session__0: 'b',
        __txn_abc123: 'c',
        appSession: 'd',
      }),
    );

    const cleared = res.cookies.getAll().filter((cookie) => cookie.value === '');
    expect(cleared.map((cookie) => cookie.name).sort()).toEqual([
      '__session',
      '__session__0',
      '__txn_abc123',
      'appSession',
    ]);
    for (const cookie of cleared) {
      expect(cookie.maxAge).toBe(0);
      expect(cookie.path).toBe('/');
    }
  });

  it('leaves unrelated cookies alone', async () => {
    const res = await GET(requestWithCookies({ theme: 'dark' }));

    expect(res.cookies.get('theme')).toBeUndefined();
  });
});
