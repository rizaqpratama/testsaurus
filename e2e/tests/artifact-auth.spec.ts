import { expect, test } from "@playwright/test";
import { loadRuntimeState } from "../src/runtime-state";

/**
 * Acceptance criteria for issue #96 (pen test finding #3): `GET /uploads/{key}`
 * returned artifacts to anyone who knew a storage key — no token, no membership
 * check. The report reproduces it with curl and no credentials, which is what
 * these do.
 *
 * Artifact-specific member/non-member behavior remains covered by guard unit
 * specs. This file checks anonymous refusal; the authenticated catalog smoke
 * uses the isolated HTTPS issuer for real JWT/JWKS verification.
 */
const REFUSED = [401, 403];

test.describe("artifact download authorization (issue #96)", () => {
  test("the API refuses an artifact request with no credentials", async ({ request }) => {
    const apiURL = loadRuntimeState()?.apiURL;
    test.skip(!apiURL, "no API URL in runtime state");

    // `/uploads` is served outside the /api/v1 prefix, so only the origin carries over.
    const url = new URL("/uploads/artifacts/does-not-matter.png", new URL(apiURL!).origin).toString();
    const response = await request.get(url, { maxRedirects: 0 });

    // 404 would mean the route answered on its merits before checking the caller.
    expect(REFUSED).toContain(response.status());
  });

  test("a key that belongs to no artifact is refused, not merely absent", async ({ request }) => {
    // The bucket also holds project backup archives, AI chat context files and
    // knowledge uploads. This route should never have served any of them, and the
    // guard's inability to resolve a project is what now keeps them out.
    const apiURL = loadRuntimeState()?.apiURL;
    test.skip(!apiURL, "no API URL in runtime state");

    const url = new URL("/uploads/backups/project-1.zip", new URL(apiURL!).origin).toString();
    const response = await request.get(url, { maxRedirects: 0 });

    expect(REFUSED).toContain(response.status());
  });

  test("the frontend proxy route answers 401 rather than redirecting to login", async ({ request, baseURL }) => {
    // A redirect would hand an <img src> a login page, and would report 307 where
    // the criteria ask for 401.
    const response = await request.get(new URL("/api/artifacts/artifacts/x.png", baseURL!).toString(), {
      maxRedirects: 0,
    });

    expect(response.status()).toBe(401);
  });
});
