import { expect, test } from "@playwright/test";
import { loadRuntimeState } from "../src/runtime-state";

/**
 * J10 keeps anonymous refusal independent of J09's populated report lifecycle.
 * The five unseeded route-load checks were replaced by report-lifecycle.spec.ts.
 */
const REPORT_PATH = "/projects/1/test-runs/142/reports";
const BUILD = "4";

test.describe("native test-run reports gate", () => {
  test("J10: report read APIs reject unauthenticated callers", async ({ request }) => {
    const apiURL = loadRuntimeState()?.apiURL;
    if (!apiURL) throw new Error('Isolated E2E API runtime state is required');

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

});
