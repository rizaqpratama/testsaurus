import { auth0 } from "@/lib/auth0";
import { isSourceMapRequest, refusesSourceMaps } from "@/lib/source-maps";
import { NextRequest, NextResponse } from "next/server";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Issue #98: decide source maps before anything else. A deployed build answers a
  // flat 404 — ahead of the auth check, because a redirect to login would confirm
  // the path exists. `next dev` serves them, and the matcher below drags them in
  // front of the session check that would otherwise redirect them away, so they
  // have to be waved through explicitly.
  if (isSourceMapRequest(pathname)) {
    return refusesSourceMaps() ? new NextResponse(null, { status: 404 }) : NextResponse.next();
  }

  // Issue #96: the artifact proxy route checks the session itself and answers 401.
  // Redirecting here would hand an <img src> a login page instead of an image, and
  // report 307 where the finding asks for 401.
  if (pathname.startsWith("/api/artifacts/")) return NextResponse.next();

  const authRes = await auth0.middleware(request);

  // Let Auth0 callback and logout routes pass through
  if (pathname.startsWith("/auth/")) return authRes;

  // Docs site is public; don't force a login redirect for it
  if (pathname === "/docs" || pathname.startsWith("/docs/")) return authRes;

  const session = await auth0.getSession(request);
  if (!session) {
    const loginUrl = new URL("/auth/login", request.url);
    loginUrl.searchParams.set("returnTo", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return authRes;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
    // `_next/static` is excluded above so the proxy stays off the hot path for
    // bundles, but that is exactly where a source map would be served from, so
    // `.map` under it is matched back in.
    "/_next/static/(.*[.]map)",
  ],
};
