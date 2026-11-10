import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import type { StartedDockerComposeEnvironment } from "testcontainers";
import { clearRuntimeState, loadRuntimeState } from "./runtime-state";

declare global {
  // eslint-disable-next-line no-var
  var __TESTSAURUS_E2E_ENV__: StartedDockerComposeEnvironment | undefined;
}

export default async function globalTeardown() {
  const environment = globalThis.__TESTSAURUS_E2E_ENV__;

  try {
    if (environment) {
      saveComposeLogs();
      await environment.down();
    }
  } finally {
    clearRuntimeState();
    fs.rmSync(path.resolve(process.cwd(), ".generated/auth"), { recursive: true, force: true });
    globalThis.__TESTSAURUS_E2E_ENV__ = undefined;
  }
}

/** Keep every service's log from the whole run; a mid-suite failure is otherwise undiagnosable. */
function saveComposeLogs() {
  const state = loadRuntimeState();
  if (!state) return;
  try {
    const logs = execFileSync(
      "docker",
      ["compose", "-p", state.projectName, "-f", state.composeFile, "logs", "--no-color", "--timestamps"],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
    );
    const artifacts = path.resolve(process.cwd(), "artifacts");
    fs.mkdirSync(artifacts, { recursive: true });
    fs.writeFileSync(path.join(artifacts, "compose.log"), logs);
  } catch (error) {
    // Log collection must never mask the suite result or block teardown.
    console.warn(`E2E compose log collection failed: ${(error as Error).message}`);
  }
}
