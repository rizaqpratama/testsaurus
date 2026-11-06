import helmet from 'helmet';
import type { RequestHandler } from 'express';

/**
 * HTTP security response headers (issue #92, pen test finding #12).
 *
 * Applied globally in `main.ts` rather than per-route: the finding is about every
 * response, and a per-controller decorator is one forgotten import away from a gap.
 *
 * Helmet covers all of these except Permissions-Policy, which it has never
 * implemented — that one is set by hand below.
 */
const PERMISSIONS_POLICY = 'geolocation=(), microphone=(), camera=()';

/** One year, the value the finding asks for. */
const HSTS_MAX_AGE_SECONDS = 31536000;

type CspDirectives = Record<string, string[]>;

/**
 * The API answers with JSON and file downloads — it never needs to load a resource
 * of any kind, so its policy can be the strictest one there is.
 */
const API_CSP: CspDirectives = {
  'default-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'none'"],
};

/**
 * Swagger UI is the one HTML page the API serves, and it boots from an inline
 * <script> with inline styles. Under `API_CSP` it renders blank, so it gets its own
 * policy — narrower than an exemption, since everything else still applies.
 */
const SWAGGER_UI_CSP: CspDirectives = {
  'default-src': ["'self'"],
  'script-src': ["'self'", "'unsafe-inline'"],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'base-uri': ["'self'"],
};

function build(directives: CspDirectives): RequestHandler {
  const helmetMiddleware = helmet({
    contentSecurityPolicy: { useDefaults: false, directives },
    strictTransportSecurity: {
      maxAge: HSTS_MAX_AGE_SECONDS,
      includeSubDomains: true,
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    xFrameOptions: { action: 'deny' },
  });

  return (req, res, next) => {
    res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
    helmetMiddleware(req, res, next);
  };
}

export function securityHeaders(): RequestHandler {
  return build(API_CSP);
}

export function swaggerUiSecurityHeaders(): RequestHandler {
  return build(SWAGGER_UI_CSP);
}
