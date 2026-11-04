import { expect, test } from "@playwright/test";
import { loadRuntimeState } from "../src/runtime-state";
import { authenticate } from "../src/auth-fixture";

/**
 * Release gate for native Reports (issue #184): protected report APIs and
 * deep-link routes for overview, suites, behaviors, packages, and scenario.
 */
const REPORT_PATH = "/projects/1/test-runs/142/reports";
const BUILD = "4";

test.describe("native test-run reports gate", () => {
  test("report read APIs reject unauthenticated callers", async ({ request }) => {
    const apiURL = loadRuntimeState()?.apiURL;
    test.skip(!apiURL, "no API URL in runtime state");

    const paths = [
      `${REPORT_PATH}?build=${BUILD}`,
      `${REPORT_PATH}/scenarios?build=${BUILD}`,
      `${REPORT_PATH}/behaviors?build=${BUILD}`,
      `${REPORT_PATH}/packages?build=${BUILD}`,
    ];

    for (const path of paths) {
      const response = await request.get(`${apiURL}${path}`, { maxRedirects: 0 });
      expect([401, 403]).toContain(response.status());
    }
  });

  const viewPaths = [
    `${REPORT_PATH}?build=${BUILD}`,
    `${REPORT_PATH}?build=${BUILD}&view=suites`,
    `${REPORT_PATH}?build=${BUILD}&view=behaviors`,
    `${REPORT_PATH}?build=${BUILD}&view=packages`,
    `${REPORT_PATH}?build=${BUILD}&view=suites&scenario=00000000-0000-0000-0000-000000000001`,
  ];

  for (const path of viewPaths) {
    test(`reports route loads without server error (${path})`, async ({ page, request, baseURL }) => {
      await authenticate(page, request, baseURL!);
      const response = await page.goto(new URL(path, baseURL!).toString(), { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBeLessThan(500);
      await expect(page.locator("body")).toBeVisible();
    });
  }
});
