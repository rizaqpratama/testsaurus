import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { DockerComposeEnvironment, type StartedDockerComposeEnvironment, Wait } from "testcontainers";
import { saveRuntimeState } from "./runtime-state";
import { request } from '@playwright/test';
import { createActor } from './auth-fixture';

declare global {
  // eslint-disable-next-line no-var
  var __TESTSAURUS_E2E_ENV__: StartedDockerComposeEnvironment | undefined;
}

export default async function globalSetup() {
  const composeFile = path.resolve(process.cwd(), "..", "compose.e2e.yml");
  const composeDir = path.dirname(composeFile);
  const composeName = `testsaurus-e2e-${Date.now()}`;

  const tls = path.resolve(process.cwd(), '.generated/auth');
  fs.mkdirSync(tls, { recursive: true });
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2',
    '-keyout', path.join(tls, 'key.pem'), '-out', path.join(tls, 'cert.pem'),
    '-subj', '/CN=fake-auth', '-addext', 'subjectAltName=DNS:fake-auth'], { stdio: 'ignore' });

  // Extra compose files layered on top, comma-separated and relative to the repo root.
  // CI adds compose.e2e.ci.yml to cache image layers between runs.
  const overrides = (process.env.E2E_COMPOSE_OVERRIDE ?? '').split(',').map(f => f.trim()).filter(Boolean);

  let environment: StartedDockerComposeEnvironment;
  try {
    environment = await new DockerComposeEnvironment(composeDir, [path.basename(composeFile), ...overrides])
      .withProjectName(composeName)
      .withBuild()
      // Empty keeps the compose default (the Jira fixture).
      .withEnvironment({ E2E_JIRA_BASE_URL: process.env.E2E_JIRA_BASE_URL ?? '' })
      .withStartupTimeout(180_000)
      .withWaitStrategy("backend-1", Wait.forHealthCheck())
      .withWaitStrategy("frontend-1", Wait.forHealthCheck())
      .up();
  } catch (error) {
    // A partial startup may never return a handle. Clean only this owned project.
    try {
      const logs = execFileSync('docker', ['compose', '-p', composeName, '-f', composeFile, 'logs', '--no-color', '--tail', '100'], { encoding: 'utf8' });
      const artifacts = path.resolve(process.cwd(), 'artifacts');
      fs.mkdirSync(artifacts, { recursive: true });
      fs.writeFileSync(path.join(artifacts, 'setup.log'), logs);
      console.error(`E2E startup logs saved to ${path.join(artifacts, 'setup.log')}`);
    } catch { /* Preserve the original startup failure even if log collection fails. */ }
    try {
      execFileSync('docker', ['compose', '-p', composeName, '-f', composeFile, 'down', '--volumes', '--remove-orphans'], { stdio: 'ignore' });
    } finally {
      fs.rmSync(tls, { recursive: true, force: true });
    }
    throw error;
  }

  globalThis.__TESTSAURUS_E2E_ENV__ = environment;

  const frontend = environment.getContainer("frontend-1");
  const backend = environment.getContainer("backend-1");
  const host = frontend.getHost() === "localhost" ? "127.0.0.1" : frontend.getHost();

  saveRuntimeState({
    apiURL: `http://${backend.getHost()}:${backend.getMappedPort(3001)}/api/v1`,
    baseURL: `http://${host}:${frontend.getMappedPort(3000)}`,
    composeFile,
    projectName: composeName,
    authURL: `https://${environment.getContainer("fake-auth-1").getHost()}:${environment.getContainer("fake-auth-1").getMappedPort(443)}`,
  });

  // The first synced user becomes admin. Bootstrap explicitly so spec order and
  // worker scheduling cannot accidentally give an outsider administrative access.
  const client = await request.newContext();
  try {
    const admin = await createActor(client);
    if (!admin.user.isSuperAdmin) throw new Error('E2E bootstrap identity must be the first user and a super admin');
  } catch (error) {
    await environment.down();
    globalThis.__TESTSAURUS_E2E_ENV__ = undefined;
    const { clearRuntimeState } = await import('./runtime-state');
    clearRuntimeState();
    fs.rmSync(tls, { recursive: true, force: true });
    throw error;
  } finally {
    await client.dispose();
  }
}
