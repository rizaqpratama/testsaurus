import { clearRuntimeState } from "./runtime-state";

declare global {
  // eslint-disable-next-line no-var
  var __TESTSAURUS_E2E_ENV__: { down(): Promise<void> } | undefined;
}

export default async function globalTeardown() {
  const environment = globalThis.__TESTSAURUS_E2E_ENV__;

  try {
    if (environment) {
      await environment.down();
    }
  } finally {
    clearRuntimeState();
    globalThis.__TESTSAURUS_E2E_ENV__ = undefined;
  }
}
