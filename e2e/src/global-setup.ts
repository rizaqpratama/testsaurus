import path from "node:path";
import { DockerComposeEnvironment, type StartedDockerComposeEnvironment, Wait } from "testcontainers";
import { saveRuntimeState } from "./runtime-state";

declare global {
  // eslint-disable-next-line no-var
  var __TESTSAURUS_E2E_ENV__: StartedDockerComposeEnvironment | undefined;
}

export default async function globalSetup() {
  const composeFile = path.resolve(process.cwd(), "..", "compose.e2e.yml");
  const composeDir = path.dirname(composeFile);
  const composeName = `testsaurus-e2e-${Date.now()}`;

  const environment = await new DockerComposeEnvironment(composeDir, path.basename(composeFile))
    .withProjectName(composeName)
    .withBuild()
    .withWaitStrategy("backend", Wait.forHealthCheck())
    .withWaitStrategy("frontend", Wait.forHealthCheck())
    .up();

  globalThis.__TESTSAURUS_E2E_ENV__ = environment;

  const frontend = environment.getContainer("frontend-1");
  const backend = environment.getContainer("backend-1");
  const host = frontend.getHost();

  saveRuntimeState({
    apiURL: `http://${backend.getHost()}:${backend.getMappedPort(3001)}/api/v1`,
    baseURL: `http://${host}:${frontend.getMappedPort(3000)}`,
    composeFile,
    projectName: composeName,
  });
}
