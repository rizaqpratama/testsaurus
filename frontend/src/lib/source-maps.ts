/**
 * Source map exposure guard (issue #98, pen test finding #10).
 *
 * Two things keep `*.map` off the wire, and this is the second one. The first is
 * `productionBrowserSourceMaps: false` in `next.config.ts`, which stops the build
 * emitting browser maps at all. That is the fix; this is the net under it, so a
 * future config change, a dependency that ships its own `.map`, or a file dropped
 * into `public/` cannot quietly re-expose the original sources.
 *
 * Server-side maps under `.next/server` are deliberately left alone: they are never
 * reachable over HTTP, and they are what makes a production stack trace readable.
 */

/** Suffix match only — the guard is about what the URL asks for, not where it lives. */
export function isSourceMapRequest(pathname: string): boolean {
  // `nextUrl.pathname` is already query-free, but a raw URL string may not be.
  const path = pathname.split(/[?#]/, 1)[0];
  return path.toLowerCase().endsWith('.map');
}

/**
 * Only deployed builds refuse them. `next dev` serves maps on purpose so browser
 * devtools can map a stack frame back to the TypeScript that produced it, and the
 * finding is about what the deployed frontend exposes, not a localhost dev server.
 */
export function refusesSourceMaps(nodeEnv: string | undefined = process.env.NODE_ENV): boolean {
  return nodeEnv === 'production';
}
