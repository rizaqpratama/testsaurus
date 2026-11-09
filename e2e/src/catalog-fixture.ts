import { randomUUID } from 'node:crypto';
import { test as base, expect, type APIResponse } from '@playwright/test';
import { createActor } from './auth-fixture';

type Actor = Awaited<ReturnType<typeof createActor>>;
type RecordWithId = { id: number; name: string };
type Catalog = {
  project: RecordWithId;
  folder: RecordWithId;
  testCase: { id: number; title: string; content: string };
};
type Key = { id: number; headers: Record<string, string> };
type Fixtures = {
  admin: Actor;
  member: Actor;
  reader: Actor;
  outsider: Actor;
  catalog: Catalog;
  otherCatalog: Catalog;
  createKey: (actor: Actor, projectIds: number[], scopes: string[]) => Promise<Key>;
};

export async function data<T>(response: Pick<APIResponse, 'ok' | 'status' | 'url' | 'json'>): Promise<T> {
  // Do not dump response bodies: key-creation responses contain credentials.
  expect(response.ok(), `${response.status()} ${response.url()}`).toBeTruthy();
  return (await response.json()).data as T;
}

export const test = base.extend<Fixtures>({
  admin: async ({ request }, use) => { await use(await createActor(request)); },
  member: async ({ request }, use) => { await use(await createActor(request, `auth0|e2e-member-${randomUUID()}`)); },
  reader: async ({ request }, use) => { await use(await createActor(request, `auth0|e2e-reader-${randomUUID()}`)); },
  outsider: async ({ request }, use) => { await use(await createActor(request, `auth0|e2e-outsider-${randomUUID()}`)); },
  catalog: async ({ request, admin, member, reader }, use) => {
    const headers = admin.headers;
    const project = await data<RecordWithId>(await request.post(`${admin.apiURL}/projects`, {
      headers, data: { name: `E2E catalog ${randomUUID()}`, tcPrefix: randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase() },
    }));
    try {
      const roles = await data<Array<RecordWithId>>(await request.get(`${admin.apiURL}/roles`, { headers }));
      for (const [actor, name] of [[member, 'Member'], [reader, 'Tester']] as const) {
        const role = roles.find(role => role.name === name);
        expect(role, `Seeded role ${name}`).toBeDefined();
        await data(await request.post(`${admin.apiURL}/projects/${project.id}/members`, {
          headers, data: { userId: actor.user.id, roleIds: [role!.id] },
        }));
      }
      const suites = await data<Array<RecordWithId>>(await request.get(`${admin.apiURL}/projects/${project.id}/test-suites`, { headers }));
      const folder = await data<RecordWithId>(await request.post(`${admin.apiURL}/projects/${project.id}/folders`, {
        headers, data: { name: 'Checkout', testSuiteId: suites[0].id },
      }));
      const testCase = await data<Catalog['testCase']>(await request.post(`${admin.apiURL}/folders/${folder.id}/test-cases`, {
        headers, data: { title: 'Original checkout', content: 'Scenario: checkout\n  Given a cart\n  When I pay\n  Then checkout succeeds' },
      }));
      await use({ project, folder, testCase });
    } finally {
      expect((await request.delete(`${admin.apiURL}/projects/${project.id}`, { headers })).ok()).toBeTruthy();
    }
  },
  otherCatalog: async ({ request, admin }, use) => {
    const headers = admin.headers;
    const project = await data<RecordWithId>(await request.post(`${admin.apiURL}/projects`, {
      headers, data: { name: `E2E other project ${randomUUID()}` },
    }));
    try {
      const suites = await data<Array<RecordWithId>>(await request.get(`${admin.apiURL}/projects/${project.id}/test-suites`, { headers }));
      const folder = await data<RecordWithId>(await request.post(`${admin.apiURL}/projects/${project.id}/folders`, {
        headers, data: { name: 'Private folder', testSuiteId: suites[0].id },
      }));
      const testCase = await data<Catalog['testCase']>(await request.post(`${admin.apiURL}/folders/${folder.id}/test-cases`, {
        headers, data: { title: 'Other project case', content: 'Scenario: private\n  Given private data' },
      }));
      await use({ project, folder, testCase });
    } finally {
      expect((await request.delete(`${admin.apiURL}/projects/${project.id}`, { headers })).ok()).toBeTruthy();
    }
  },
  createKey: async ({ request }, use) => {
    const issued: Array<{ actor: Actor; id: number }> = [];
    try {
      await use(async (actor, projectIds, scopes) => {
        const key = await data<{ key: { id: number }; plainKey: string }>(await request.post(`${actor.apiURL}/users/me/api-keys`, {
          headers: actor.headers, data: { name: `E2E ${randomUUID()}`, projectIds, scopes },
        }));
        issued.push({ actor, id: key.key.id });
        return { id: key.key.id, headers: { 'X-API-Key': key.plainKey } };
      });
    } finally {
      for (const { actor, id } of issued) {
        const response = await request.delete(`${actor.apiURL}/users/me/api-keys/${id}`, { headers: actor.headers });
        // A test may already have revoked (deleted) its own key.
        expect([204, 404]).toContain(response.status());
      }
    }
  },
});

export { expect };
