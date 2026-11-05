import fs from "node:fs";
import path from "node:path";
import type { StartedDockerComposeEnvironment } from "testcontainers";
import { clearRuntimeState } from "./runtime-state";

declare global {
  // eslint-disable-next-line no-var
  var __TESTSAURUS_E2E_ENV__: StartedDockerComposeEnvironment | undefined;
}

export default async function globalTeardown() {
  const environment = globalThis.__TESTSAURUS_E2E_ENV__;

  try {
    if (environment) {
      await environment.down();
    }
  } finally {
    clearRuntimeState();
    fs.rmSync(path.resolve(process.cwd(), ".generated/auth"), { recursive: true, force: true });
    globalThis.__TESTSAURUS_E2E_ENV__ = undefined;
  }
}
