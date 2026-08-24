import { auth0 } from '@/lib/auth0';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Authenticated proxy for test-run artifacts (issue #96, pen test finding #3).
 *
 * The API answers `/uploads/*key` and now requires a bearer token plus project
 * membership. A browser cannot supply either on an `<img src>` or an
 * `<a download>`: the header cannot be set, and the Auth0 session cookie belongs
 * to this origin, not the API's. This route is same-origin, so the cookie arrives
 * here, and the token is added server-side on the browser's behalf — which keeps
 * the markup in TestRunDetail unchanged.
 */

/**
 * `NEXT_PUBLIC_API_URL` is the address the *browser* uses; inside a container the
 * API usually lives somewhere else, so the server-side hop gets its own variable
 * and falls back for local development where the two are the same.
 */
const API_URL =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

/** `/uploads` sits outside the `/api/v1` prefix, so only the origin carries over. */
function uploadsUrl(objectKey: string): string {
  return `${new URL(API_URL).origin}/uploads/${objectKey}`;
}

/** Everything the browser needs to render or save the file, and nothing else. */
const FORWARDED_HEADERS = [
  'content-type',
  'content-disposition',
  'content-length',
  'cache-control',
  'x-content-type-options',
];

export async function GET(_request: NextRequest, context: { params: Promise<{ key: string[] }> }) {
  const session = await auth0.getSession();
  if (!session) return new NextResponse(null, { status: 401 });

  const { key } = await context.params;
  const objectKey = key.map(encodeURIComponent).join('/');

  const { token } = await auth0.getAccessToken({ audience: process.env.AUTH0_AUDIENCE });

  const upstream = await fetch(uploadsUrl(objectKey), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  // The API's own answer is the useful one — a 403 here means "not your project",
  // and rewriting it would hide the very behaviour this route exists to enforce.
  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }

  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
