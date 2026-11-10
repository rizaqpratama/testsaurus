import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type RuntimeState = {
  apiURL: string;
  authURL?: string;
  baseURL: string;
  composeFile: string;
  projectName: string;
};

// One file per machine by default. CI points E2E_STATE_DIR at the job's own temp
// directory so a stale or concurrent run elsewhere on the host cannot be read.
const stateDir = process.env.E2E_STATE_DIR || path.join(os.tmpdir(), "testsaurus-e2e");
const stateFile = path.join(stateDir, "runtime-state.json");

export function getStateFilePath() {
  return stateFile;
}

export function loadRuntimeState(): RuntimeState | null {
  if (!fs.existsSync(stateFile)) {
    return null;
  }

  return JSON.parse(fs.readFileSync(stateFile, "utf8")) as RuntimeState;
}

export function saveRuntimeState(state: RuntimeState) {
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}

export function clearRuntimeState() {
  if (fs.existsSync(stateFile)) {
    fs.rmSync(stateFile, { force: true });
  }
}
