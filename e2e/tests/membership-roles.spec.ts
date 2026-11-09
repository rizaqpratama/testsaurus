import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate, createActor } from '../src/auth-fixture';

type Role = { id: number; name: string };
type Project = { id: number; name: string };

test('J14: adding, changing, and removing a member updates effective access after reload', async ({ page, browser, request, baseURL, catalog, admin }) => {
  const newcomer = await createActor(request, `auth0|e2e-role-transition-${randomUUID()}`);
  const roles = await data<Role[]>(await request.get(`${admin.apiURL}/roles`, { headers: admin.headers }));
  const readRole = roles.find(role => role.name === 'Tester');
  const writeRole = roles.find(role => role.name === 'Member');
  expect(readRole, 'Seeded read-only Tester role').toBeDefined();
  expect(writeRole, 'Seeded Member write role').toBeDefined();
  const membersURL = `${admin.apiURL}/projects/${catalog.project.id}/members`;
  const memberURL = `${membersURL}/${newcomer.user.id}`;
  const caseURL = `${admin.apiURL}/test-cases/${catalog.testCase.id}`;

  await authenticate(page, request, baseURL!);
  const newcomerContext = await browser.newContext({ baseURL: baseURL! });
  const newcomerPage = await newcomerContext.newPage();
  try {
    await test.step('Admin adds a new user with the read-only role', async () => {
      await page.goto(`/projects/${catalog.project.id}/settings/members`);
      await page.getByText('Search users…', { exact: true }).click();
      await page.getByPlaceholder('Search users…').fill(newcomer.sessionUser.email);
      await page.getByRole('button').filter({ hasText: newcomer.sessionUser.email }).click();
      await page.getByRole('heading', { name: 'Add Member', exact: true }).locator('..').getByRole('button', { name: 'Tester', exact: true }).click();
      const addedResponse = page.waitForResponse(response => new URL(response.url()).pathname === new URL(membersURL).pathname && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Add Member', exact: true }).click();
      const added = await data<{ userId: number; roles: Role[] }>(await addedResponse);
      expect(added).toMatchObject({ userId: newcomer.user.id, roles: [{ id: readRole!.id, name: 'Tester' }] });
      expect((await request.get(caseURL, { headers: newcomer.headers })).status()).toBe(200);
      expect((await request.post(`${admin.apiURL}/folders/${catalog.folder.id}/test-cases`, {
        headers: newcomer.headers, data: { title: 'Read role cannot write' },
      })).status()).toBe(403);
      const projects = await data<Project[]>(await request.get(`${newcomer.apiURL}/projects`, { headers: newcomer.headers }));
      expect(projects.some(project => project.id === catalog.project.id)).toBeTruthy();
      await authenticate(newcomerPage, request, baseURL!, newcomer.sub);
      await newcomerPage.goto(`/projects/${catalog.project.id}/test-cases/${catalog.testCase.id}`);
      await expect(newcomerPage.getByRole('main').getByText(catalog.testCase.title, { exact: true }).first()).toBeVisible();
    });

    await test.step('Changing the role to Member grants writes and survives a fresh read', async () => {
      await page.goto(`/projects/${catalog.project.id}/settings/members`);
      const row = page.getByRole('row').filter({ hasText: newcomer.sessionUser.email });
      await row.getByRole('button', { name: 'Tester', exact: true }).click();
      await row.getByRole('button', { name: 'Tester', exact: true }).click();
      await row.getByRole('button', { name: 'Member', exact: true }).click();
      const updatedResponse = page.waitForResponse(response => new URL(response.url()).pathname === new URL(memberURL).pathname && response.request().method() === 'PATCH');
      await row.getByRole('button', { name: 'Save', exact: true }).click();
      const updated = await data<{ userId: number; roles: Role[] }>(await updatedResponse);
      expect(updated).toMatchObject({ userId: newcomer.user.id, roles: [{ id: writeRole!.id, name: 'Member' }] });
      await page.reload();
      await expect(row.getByRole('button', { name: 'Member', exact: true })).toBeVisible();
      await newcomerPage.goto(`/projects/${catalog.project.id}/test-cases/new?folderId=${catalog.folder.id}`);
      await newcomerPage.getByPlaceholder('Describe the test case...').fill('Member access after role change');
      await newcomerPage.locator('.cm-content[contenteditable=true]').fill('Scenario: member access\n Given granted write access');
      const createdResponse = newcomerPage.waitForResponse(response => response.url().endsWith(`/folders/${catalog.folder.id}/test-cases`) && response.request().method() === 'POST');
      await newcomerPage.getByRole('button', { name: 'Create Test Case', exact: true }).click();
      const created = await data<{ id: number; title: string }>(await createdResponse);
      expect(created.title).toBe('Member access after role change');
      expect(await data<{ title: string }>(await request.get(`${admin.apiURL}/test-cases/${created.id}`, { headers: newcomer.headers }))).toMatchObject({ title: created.title });
    });

    await test.step('Admin removes the member; project listing and direct resource access are revoked', async () => {
      await authenticate(page, request, baseURL!);
      await page.goto(`/projects/${catalog.project.id}/settings/members`);
      const row = page.getByRole('row').filter({ hasText: newcomer.sessionUser.email });
      const removed = page.waitForResponse(response => new URL(response.url()).pathname === new URL(memberURL).pathname && response.request().method() === 'DELETE');
      await row.getByRole('button', { name: 'Remove member', exact: true }).click();
      expect((await removed).status()).toBe(204);
      await page.reload();
      await expect(row).toHaveCount(0);
      const projects = await data<Project[]>(await request.get(`${newcomer.apiURL}/projects`, { headers: newcomer.headers }));
      expect(projects.some(project => project.id === catalog.project.id)).toBeFalsy();
      expect((await request.get(caseURL, { headers: newcomer.headers })).status()).toBe(403);
      expect((await request.get(`${admin.apiURL}/test-cases/${catalog.testCase.id}`, { headers: admin.headers })).status()).toBe(200);
    });
  } finally { await newcomerContext.close(); }
});
