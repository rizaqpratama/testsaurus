import { defineConfig, devices } from "@playwright/test";
import { loadRuntimeState } from "./src/runtime-state";

const runtimeState = loadRuntimeState();
const baseURL = process.env.E2E_BASE_URL ?? runtimeState?.baseURL ?? "http://127.0.0.1:3300";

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
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
