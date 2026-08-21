import { describe, it, expect } from 'vitest';
import { securityHeaders } from './security-headers';

/**
 * Issue #92 (pen test finding #12): the frontend returned none of the recommended
 * security response headers. The policy lives here rather than inline in
 * next.config.ts so it can be asserted without a build.
 */
function headerMap(apiUrl?: string): Record<string, string> {
  return Object.fromEntries(securityHeaders(apiUrl).map((h) => [h.key.toLowerCase(), h.value]));
}

describe('securityHeaders', () => {
  it('carries every header the finding asks for', () => {
    expect(headerMap()).toMatchObject({
      'content-security-policy': expect.any(String),
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'geolocation=(), microphone=(), camera=()',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-frame-options': 'DENY',
    });
  });

  it('refuses framing in the CSP as well as the legacy header', () => {
    expect(headerMap()['content-security-policy']).toContain("frame-ancestors 'none'");
  });
});

describe('securityHeaders — connect-src', () => {
  it('allows calls to the API origin', () => {
    // The API is a separate host in every deployed environment. Without this the
    // CSP blocks every fetch the app makes and the whole UI goes dark — the
    // failure mode the issue warns about under "test the CSP carefully".
    const csp = headerMap('https://api-testsaurus.qa.tech.nv/api/v1')['content-security-policy'];

    expect(csp).toContain("connect-src 'self' https://api-testsaurus.qa.tech.nv");
  });

  it('takes the origin only, not the API path', () => {
    // connect-src matches by origin; leaving /api/v1 on the end is a silent
    // mismatch that only shows up as a blocked request in the browser.
    const csp = headerMap('https://api-testsaurus.qa.tech.nv/api/v1')['content-security-policy'];

    expect(csp).not.toContain('/api/v1');
  });

  it('falls back to self when no API URL is configured', () => {
    expect(headerMap()['content-security-policy']).toContain("connect-src 'self'");
  });

  it('ignores an unparseable API URL rather than emitting a broken directive', () => {
    const csp = headerMap('not-a-url')['content-security-policy'];

    expect(csp).toContain("connect-src 'self'");
    expect(csp).not.toContain('not-a-url');
  });
});

describe('securityHeaders — Next.js compatibility', () => {
  it("permits Next's inline hydration bootstrap", () => {
    // Next injects inline <script> for hydration and streaming. Without
    // 'unsafe-inline' the app renders and never becomes interactive. Nonces are
    // the stricter answer but force every page to render dynamically.
    const csp = headerMap()['content-security-policy'];

    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
  });

  it('allows the blob and data images the app renders', () => {
    expect(headerMap()['content-security-policy']).toContain("img-src 'self' blob: data:");
  });
});
