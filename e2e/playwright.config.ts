import { defineConfig, devices } from "@playwright/test";
import { loadRuntimeState } from "./src/runtime-state";

const runtimeState = loadRuntimeState();
const baseURL = process.env.E2E_BASE_URL ?? runtimeState?.baseURL ?? "http://127.0.0.1:3300";

// Scales the default test and expect timeouts for slower or shared hosts (CI uses 2).
// Explicit test.setTimeout() values in specs are not scaled.
const timeoutFactor = Number(process.env.E2E_TIMEOUT_FACTOR ?? 1);
if (!Number.isFinite(timeoutFactor) || timeoutFactor < 1) {
  throw new Error(`E2E_TIMEOUT_FACTOR must be a number >= 1, got "${process.env.E2E_TIMEOUT_FACTOR}"`);
}

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./src/global-setup.ts",
  globalTeardown: "./src/global-teardown.ts",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // The suite is validated serially on one shared stack with no blanket retries.
  retries: 0,
  workers: 1,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    // retries are off, so "on-first-retry" would never record a local failure.
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    viewport: { width: 1440, height: 900 },
  },
  outputDir: "./artifacts/test-results",
  timeout: 60_000 * timeoutFactor,
  expect: {
    timeout: 10_000 * timeoutFactor,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
