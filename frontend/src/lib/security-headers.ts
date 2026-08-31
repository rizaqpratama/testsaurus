/**
 * HTTP security response headers (issue #92, pen test finding #12).
 *
 * Consumed by `next.config.ts` via its `headers()` hook, which applies them to every
 * response Next serves — pages, static assets and the proxied /docs alike.
 *
 * The policy is deliberately not nonce-based. Nonces need a middleware and force
 * every page to render dynamically, since Next can only inject one during a request;
 * this app prerenders all 44 of its pages today. `'unsafe-inline'` is the cost, and
 * the finding anticipates tightening it later.
 */
export interface SecurityHeader {
  key: string;
  value: string;
}

const PERMISSIONS_POLICY = 'geolocation=(), microphone=(), camera=()';

/** One year, the value the finding asks for. */
const STRICT_TRANSPORT_SECURITY = 'max-age=31536000; includeSubDomains';

/**
 * `NEXT_PUBLIC_API_URL` points at the API including its path (`.../api/v1`), but a
 * CSP source is matched by origin. Returns null for anything unparseable so a bad
 * env var degrades to a policy that is merely strict, never a malformed one.
 */
function apiOrigin(apiUrl: string | undefined): string | null {
  if (!apiUrl) return null;
  try {
    return new URL(apiUrl).origin;
  } catch {
    return null;
  }
}

export function securityHeaders(
  apiUrl: string | undefined = process.env.NEXT_PUBLIC_API_URL,
): SecurityHeader[] {
  const origin = apiOrigin(apiUrl);

  const csp = [
    "default-src 'self'",
    // Next boots hydration from inline <script>; 'unsafe-eval' is what React Refresh
    // needs in development.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // The API is a separate origin in every deployed environment. Omit it and the
    // CSP blocks every request the app makes.
    `connect-src ${["'self'", ...(origin ? [origin] : [])].join(' ')}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');

  return [
    { key: 'Content-Security-Policy', value: csp },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
    { key: 'Strict-Transport-Security', value: STRICT_TRANSPORT_SECURITY },
    { key: 'X-Frame-Options', value: 'DENY' },
  ];
}
