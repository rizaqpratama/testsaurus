import { NextRequest, NextResponse } from 'next/server';

/**
 * Auth0 cookie name prefixes: `__session` (plus `__session__0`, `__session__1`…
 * chunks), `__txn_{state}` transaction cookies, and the legacy v3 `appSession`.
 */
const AUTH_COOKIE_PREFIXES = ['__session', '__txn_', 'appSession'];

/**
 * Clears local auth cookies, then hands off to /auth/logout so the Auth0 side of
 * the session is dropped too — otherwise a rejected account stays signed in at
 * the IdP and /auth/login silently fails again instead of showing the form.
 * Reached from /auth/error when a callback fails.
 */
export async function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL('/auth/logout', request.url));

  for (const cookie of request.cookies.getAll()) {
    if (AUTH_COOKIE_PREFIXES.some((prefix) => cookie.name.startsWith(prefix))) {
      response.cookies.set(cookie.name, '', { path: '/', maxAge: 0 });
    }
  }

  return response;
}
