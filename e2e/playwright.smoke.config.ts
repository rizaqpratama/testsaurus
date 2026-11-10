import { defineConfig, devices } from '@playwright/test';
import { loadRuntimeState } from './src/runtime-state';

// Opt-in live-sandbox smoke tests. Credentials come from the gitignored
// e2e/.env.smoke and are never printed. Run with `npm run test:smoke:jira`.
try { process.loadEnvFile('.env.smoke'); } catch { /* Missing file: the specs skip themselves. */ }
// Point the isolated backend at the sandbox Jira instead of the fixture.
if (process.env.SMOKE_JIRA_BASE_URL) process.env.E2E_JIRA_BASE_URL = process.env.SMOKE_JIRA_BASE_URL.replace(/\/+$/, '');

const runtimeState = loadRuntimeState();

export default defineConfig({
  testDir: './smoke',
  globalSetup: './src/global-setup.ts',
  globalTeardown: './src/global-teardown.ts',
  fullyParallel: false,
  forbidOnly: true,
  // Live tests share one issue: serialize them and never retry blindly.
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? runtimeState?.baseURL ?? 'http://127.0.0.1:3300',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  outputDir: './artifacts/smoke-results',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
