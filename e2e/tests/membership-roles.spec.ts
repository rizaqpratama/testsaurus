import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate, createActor } from '../src/auth-fixture';

type Role = { id: number; name: string };
type Project = { id: number; name: string };

test('J14: adding, changing, and removing a member updates effective access after reload', async ({ page, request, baseURL, catalog, admin }) => {
  const newcomer = await createActor(request, `auth0|e2e-role-transition-${randomUUID()}`);
  const roles = await data<Role[]>(await request.get(`${admin.apiURL}/roles`, { headers: admin.headers }));
  const readRole = roles.find(role => role.name === 'Tester');
  const writeRole = roles.find(role => role.name === 'Member');
  expect(readRole, 'Seeded read-only Tester role').toBeDefined();
  expect(writeRole, 'Seeded Member write role').toBeDefined();
  const membersURL = `${admin.apiURL}/projects/${catalog.project.id}/members`;
  const memberURL = `${membersURL}/${newcomer.user.id}`;
  const caseURL = `${admin.apiURL}/test-cases/${catalog.testCase.id}`;

  await test.step('Admin adds a new user with the read-only role', async () => {
    const added = await data<{ userId: number; roles: Role[] }>(await request.post(membersURL, {
      headers: admin.headers, data: { userId: newcomer.user.id, roleIds: [readRole!.id] },
    }));
    expect(added).toMatchObject({ userId: newcomer.user.id, roles: [{ id: readRole!.id, name: 'Tester' }] });
    expect((await request.get(caseURL, { headers: newcomer.headers })).status()).toBe(200);
    expect((await request.post(`${admin.apiURL}/folders/${catalog.folder.id}/test-cases`, {
      headers: newcomer.headers, data: { title: 'Read role cannot write' },
    })).status()).toBe(403);
    const projects = await data<Project[]>(await request.get(`${newcomer.apiURL}/projects`, { headers: newcomer.headers }));
    expect(projects.some(project => project.id === catalog.project.id)).toBeTruthy();
    await authenticate(page, request, baseURL!, newcomer.sub);
    await page.goto(`/projects/${catalog.project.id}/test-cases/${catalog.testCase.id}`);
    await expect(page.getByRole('main').getByText(catalog.testCase.title, { exact: true }).first()).toBeVisible();
  });

  await test.step('Changing the role to Member grants writes and survives a fresh read', async () => {
    const updated = await data<{ userId: number; roles: Role[] }>(await request.patch(memberURL, {
      headers: admin.headers, data: { roleIds: [writeRole!.id] },
    }));
    expect(updated).toMatchObject({ userId: newcomer.user.id, roles: [{ id: writeRole!.id, name: 'Member' }] });
    const created = await data<{ id: number; title: string }>(await request.post(`${admin.apiURL}/folders/${catalog.folder.id}/test-cases`, {
      headers: newcomer.headers, data: { title: 'Member access after role change', content: 'Scenario: member access' },
    }));
    expect(created.title).toBe('Member access after role change');
    expect(await data<{ title: string }>(await request.get(`${admin.apiURL}/test-cases/${created.id}`, { headers: newcomer.headers }))).toMatchObject({ title: created.title });
  });

  await test.step('Admin removes the member; project listing and direct resource access are revoked', async () => {
    expect((await request.delete(memberURL, { headers: admin.headers })).status()).toBe(204);
    const projects = await data<Project[]>(await request.get(`${newcomer.apiURL}/projects`, { headers: newcomer.headers }));
    expect(projects.some(project => project.id === catalog.project.id)).toBeFalsy();
    expect((await request.get(caseURL, { headers: newcomer.headers })).status()).toBe(403);
    expect((await request.get(`${admin.apiURL}/test-cases/${catalog.testCase.id}`, { headers: admin.headers })).status()).toBe(200);
  });
});
