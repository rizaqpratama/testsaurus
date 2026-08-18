import { securityHeaders, swaggerUiSecurityHeaders } from './security-headers';

/**
 * Issue #92 (pen test finding #12): key pages and API endpoints returned none of
 * the recommended security response headers. These tests run the real middleware
 * — real helmet, no mocks — against a stub response and assert on what actually
 * lands on the wire.
 */
function collectHeaders(middleware: ReturnType<typeof securityHeaders>): Record<string, string> {
  const headers: Record<string, string> = {};
  const res = {
    setHeader(name: string, value: unknown) {
      headers[name.toLowerCase()] = String(value);
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    removeHeader(name: string) {
      delete headers[name.toLowerCase()];
    },
  };

  let reachedNext = false;
  middleware({} as never, res as never, () => {
    reachedNext = true;
  });
  if (!reachedNext) throw new Error('middleware did not call next()');

  return headers;
}

describe('securityHeaders — API responses (issue #92)', () => {
  it('carries every header the finding asks for', () => {
    const headers = collectHeaders(securityHeaders());

    expect(headers).toMatchObject({
      'content-security-policy': expect.any(String),
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'geolocation=(), microphone=(), camera=()',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'x-frame-options': 'DENY',
    });
  });
});

describe('securityHeaders — API content security policy', () => {
  it('forbids loading anything at all', () => {
    const csp = collectHeaders(securityHeaders())['content-security-policy'];

    // Not a default-src 'self' — the API has no scripts, styles or images of its
    // own to serve, so nothing legitimate is lost by refusing every source.
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
  });
});

describe('swaggerUiSecurityHeaders — /api/docs (issue #92)', () => {
  it('lets Swagger UI run its inline bootstrap', () => {
    // Swagger UI is the one HTML page the API serves, and it boots from an inline
    // <script> with inline styles. Under the API's default-src 'none' it renders
    // a blank page, so this route gets its own policy rather than an exemption.
    const csp = collectHeaders(swaggerUiSecurityHeaders())['content-security-policy'];

    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain('img-src');
  });

  it('still refuses framing and MIME sniffing', () => {
    // Relaxing the script policy must not quietly relax the rest of the finding.
    const headers = collectHeaders(swaggerUiSecurityHeaders());

    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['permissions-policy']).toBe('geolocation=(), microphone=(), camera=()');
  });
});
