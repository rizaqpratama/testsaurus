import { expect, test } from "@playwright/test";

/**
 * Acceptance criteria for issue #98 (pen test finding #10): the deployed frontend
 * served `/static/js/main.13652d0f.js.map`, handing over the original sources.
 *
 * Unit tests pin the guard's logic. Only this proves what the built server puts on
 * the wire — both halves of the fix (no maps emitted, and any `*.map` refused) are
 * decided at build time, so they cannot be asserted from a config object.
 */

/** Paths a scanner walks. The first is verbatim from the finding. */
const MAP_PATHS = [
  "/static/js/main.13652d0f.js.map",
  "/_next/static/chunks/main-app.js.map",
  "/_next/static/css/app.css.map",
  "/docs/_next/static/chunks/framework.js.map",
];

test.describe("source map exposure (issue #98)", () => {
  for (const path of MAP_PATHS) {
    test(`${path} is refused`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      // A redirect to login would also withhold the file, but it confirms the path
      // to whoever asked. The criteria say 404 or 403.
      expect([403, 404]).toContain(response.status());
    });
  }

  test("the served bundles carry no sourceMappingURL", async ({ request, page, baseURL }) => {
    // The guard is the net; not emitting maps is the fix. If a bundle still points
    // at one, the build regressed even though the requests above stay refused.
    const scripts: string[] = [];
    page.on("response", (response) => {
      const url = response.url();
      if (url.startsWith(baseURL!) && new URL(url).pathname.endsWith(".js")) scripts.push(url);
    });

    // /auth/error rather than /, because an unauthenticated / redirects out to the
    // identity provider and loads none of this app's bundles.
    await page.goto("/auth/error", { waitUntil: "networkidle" });
    expect(scripts.length, "no scripts were loaded, so nothing was checked").toBeGreaterThan(0);

    for (const url of scripts) {
      const body = await (await request.get(url)).text();
      expect(body, `${url} still points at a source map`).not.toContain("sourceMappingURL");
    }
  });
});
