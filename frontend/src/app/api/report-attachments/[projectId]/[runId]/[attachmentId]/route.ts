import { auth0 } from '@/lib/auth0';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Same-origin proxy for native report attachments. The API requires a bearer
 * token, which an <img> or in-page fetch cannot attach. The session cookie
 * arrives here and the token is added server-side, matching /api/artifacts.
 */
const API_URL =
  process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

const FORWARDED_HEADERS = [
  'content-type',
  'content-disposition',
  'content-length',
  'cache-control',
  'x-content-type-options',
];

export async function GET(request: NextRequest, context: { params: Promise<{ projectId: string; runId: string; attachmentId: string }> }) {
  const session = await auth0.getSession();
  if (!session) return new NextResponse(null, { status: 401 });

  const { projectId, runId, attachmentId } = await context.params;
  if (!/^\d+$/.test(projectId) || !/^\d+$/.test(runId) || !/^[0-9a-f-]{36}$/i.test(attachmentId)) {
    return new NextResponse(null, { status: 400 });
  }

  const inline = request.nextUrl.searchParams.get('inline');
  const qs = inline === '1' || inline === 'true' ? '?inline=1' : '';
  const { token } = await auth0.getAccessToken({ audience: process.env.AUTH0_AUDIENCE });
  const upstream = await fetch(
    `${API_URL}/projects/${projectId}/test-runs/${runId}/reports/attachments/${attachmentId}${qs}`,
    { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
  );

  const headers = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
