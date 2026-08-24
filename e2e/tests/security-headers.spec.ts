import { expect, test } from "@playwright/test";
import { loadRuntimeState } from "../src/runtime-state";

/**
 * Acceptance criteria for issue #92: the headers must be present on the frontend
 * AND the API origin. Unit tests pin the policy each app builds; only this proves
 * what the two servers actually put on the wire.
 */
const REQUIRED = {
  "content-security-policy": /.+/,
  "x-content-type-options": /^nosniff$/,
  "referrer-policy": /^strict-origin-when-cross-origin$/,
  "permissions-policy": /^geolocation=\(\), microphone=\(\), camera=\(\)$/,
  "strict-transport-security": /^max-age=31536000; includeSubDomains$/,
  "x-frame-options": /^DENY$/,
} as const;

test.describe("security response headers (issue #92)", () => {
  test("the frontend sets them on a page response", async ({ request, baseURL }) => {
    const response = await request.get(baseURL!, { maxRedirects: 0 });
    const headers = response.headers();

    for (const [name, pattern] of Object.entries(REQUIRED)) {
      expect(headers[name], `frontend is missing ${name}`).toMatch(pattern);
    }
  });

  test("the API sets them too", async ({ request }) => {
    const apiURL = loadRuntimeState()?.apiURL;
    test.skip(!apiURL, "no API URL in runtime state");

    const response = await request.get(new URL("/health", apiURL!).toString(), { maxRedirects: 0 });
    const headers = response.headers();

    for (const [name, pattern] of Object.entries(REQUIRED)) {
      expect(headers[name], `API is missing ${name}`).toMatch(pattern);
    }
  });

  test("the frontend CSP allows calls to the API origin", async ({ request, baseURL }) => {
    // A CSP that forgets connect-src blocks every request the app makes, so the
    // headers can be perfectly present and the app still dead.
    const apiURL = loadRuntimeState()?.apiURL;
    test.skip(!apiURL, "no API URL in runtime state");

    const response = await request.get(baseURL!, { maxRedirects: 0 });
    const csp = response.headers()["content-security-policy"];

    const connectSrc = /connect-src ([^;]+)/.exec(csp)?.[1];
    expect(connectSrc, "the CSP has no connect-src at all").toBeDefined();

    // Compared as loopback-normalised origins, not as a substring: the CSP is baked
    // from the NEXT_PUBLIC_API_URL build arg (127.0.0.1) while runtime state reports
    // whatever testcontainers' getHost() returns (localhost). Same endpoint, two
    // spellings, and a raw substring match fails on the difference alone.
    const origins = connectSrc!.trim().split(/\s+/).map(loopback);
    expect(origins).toContain(loopback(new URL(apiURL!).origin));
  });
});

/** `localhost` and `127.0.0.1` are the same host here; normalise so either passes. */
function loopback(value: string): string {
  return value.replace("//localhost:", "//127.0.0.1:");
}
