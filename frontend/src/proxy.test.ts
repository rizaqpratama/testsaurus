import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

const middleware = vi.fn();
const getSession = vi.fn();

vi.mock('@/lib/auth0', () => ({
  auth0: {
    middleware: (...args: unknown[]) => middleware(...args),
    getSession: (...args: unknown[]) => getSession(...args),
  },
}));

const { proxy, config } = await import('./proxy');

beforeEach(() => {
  middleware.mockReset().mockResolvedValue(new Response(null, { status: 200 }));
  getSession.mockReset().mockResolvedValue(null);
  // The guard is deployed-builds-only, and vitest runs with NODE_ENV=test.
  vi.stubEnv('NODE_ENV', 'production');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/**
 * Issue #98 (pen test finding #10). The build no longer emits browser source maps,
 * so these paths hold nothing today; the guard is what keeps that true if a config
 * change or a dependency puts a `.map` back under a served directory.
 */
describe('proxy — source maps', () => {
  it('404s the path the finding reported', async () => {
    const response = await proxy(new NextRequest('https://testsaurus.qa.tech.nv/static/js/main.13652d0f.js.map'));

    expect(response.status).toBe(404);
  });

  it('404s rather than redirecting to login, so the path leaks nothing', async () => {
    // An unauthenticated request to any other path answers 307 to /auth/login. That
    // difference is itself a signal, and it is why the guard runs before the session
    // check rather than after it.
    const response = await proxy(new NextRequest('https://testsaurus.qa.tech.nv/_next/static/chunks/main-app.js.map'));

    expect(response.status).toBe(404);
    expect(response.headers.get('location')).toBeNull();
    expect(middleware).not.toHaveBeenCalled();
  });

  it('404s a map under the public /docs tree too', async () => {
    const response = await proxy(new NextRequest('https://testsaurus.qa.tech.nv/docs/_next/static/chunks/app.js.map'));

    expect(response.status).toBe(404);
  });

  it('leaves maps alone in development, where devtools need them', async () => {
    // next dev serves them so a stack frame maps back to the TypeScript. Blocking
    // them there would cost debugging and protect nothing — the finding is about
    // the deployed frontend.
    vi.stubEnv('NODE_ENV', 'development');

    const response = await proxy(new NextRequest('http://localhost:3000/_next/static/chunks/app.js.map'));

    // Waved through, not merely un-blocked: the matcher puts these in front of the
    // session check, which would otherwise redirect them to login.
    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(middleware).not.toHaveBeenCalled();
  });

  it('still sends an unauthenticated page request to login', async () => {
    const response = await proxy(new NextRequest('https://testsaurus.qa.tech.nv/projects'));

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toContain('/auth/login');
  });
});

describe('proxy — matcher', () => {
  it('routes _next/static maps to the proxy despite the blanket exclusion', () => {
    // Whether Next honours it is a build-time question the e2e spec answers against
    // a real server; this only pins that the entry does not get dropped.
    expect(config.matcher).toContain('/_next/static/(.*[.]map)');
  });
});

/**
 * Issue #96: artifacts are fetched through /api/artifacts, whose route handler
 * does its own session check. Redirecting here instead would answer an <img src>
 * with a login page, and the caller would see 307 rather than the 401 the
 * acceptance criteria ask for.
 */
describe('proxy — artifact route', () => {
  it('lets the artifact route answer for itself when there is no session', async () => {
    const response = await proxy(new NextRequest('https://testsaurus.qa.tech.nv/api/artifacts/artifacts/abc.png'));

    expect(response.status).toBe(200);
    expect(response.headers.get('location')).toBeNull();
    expect(getSession).not.toHaveBeenCalled();
  });
});
