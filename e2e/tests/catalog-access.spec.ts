import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

test('J02: reader can view persisted catalog but cannot create, edit, or delete cases', async ({ page, request, baseURL, catalog, reader, member }) => {
  const url = `${member.apiURL}/test-cases/${catalog.testCase.id}`;
  await authenticate(page, request, baseURL!, reader.sub);
  await page.goto(`/projects/${catalog.project.id}/test-cases/${catalog.testCase.id}`);
  await expect(page.getByRole('main').getByText(catalog.testCase.title, { exact: true }).first()).toBeVisible();
  expect((await request.get(url, { headers: reader.headers })).status()).toBe(200);
  expect((await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: reader.headers, data: { title: 'Denied create' },
  })).status()).toBe(403);
  expect((await request.patch(url, { headers: reader.headers, data: { title: 'Denied edit' } })).status()).toBe(403);
  expect((await request.delete(url, { headers: reader.headers })).status()).toBe(403);
  const persisted = await data(await request.get(url, { headers: member.headers }));
  expect(persisted).toMatchObject({ title: catalog.testCase.title, content: catalog.testCase.content });
  const cases = await data<Array<{ id: number }>>(await request.get(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers }));
  expect(cases.map(item => item.id)).toEqual([catalog.testCase.id]);
});

test('J03: anonymous and outsider requests cannot read or mutate project resources', async ({ request, catalog, member, outsider }) => {
  const url = `${member.apiURL}/test-cases/${catalog.testCase.id}`;
  expect((await request.get(url)).status()).toBe(401);
  expect((await request.get(url, { headers: outsider.headers })).status()).toBe(403);
  expect((await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: outsider.headers })).status()).toBe(403);
  expect((await request.patch(url, { headers: outsider.headers, data: { title: 'Outsider edit' } })).status()).toBe(403);
  expect((await request.delete(url, { headers: outsider.headers })).status()).toBe(403);
  expect(await data(await request.get(url, { headers: member.headers }))).toMatchObject({ title: catalog.testCase.title });
});

test('J04: membership in project A does not authorize direct case and folder IDs from project B', async ({ request, catalog, otherCatalog, member, admin }) => {
  expect((await request.get(`${member.apiURL}/test-cases/${catalog.testCase.id}`, { headers: member.headers })).status()).toBe(200);
  const otherURL = `${member.apiURL}/test-cases/${otherCatalog.testCase.id}`;
  expect((await request.get(otherURL, { headers: member.headers })).status()).toBe(403);
  expect((await request.patch(otherURL, { headers: member.headers, data: { title: 'Cross-project edit' } })).status()).toBe(403);
  expect((await request.post(`${member.apiURL}/folders/${otherCatalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Cross-project create' },
  })).status()).toBe(403);
  expect(await data(await request.get(otherURL, { headers: admin.headers }))).toMatchObject({ title: otherCatalog.testCase.title });
  const cases = await data<Array<{ id: number }>>(await request.get(`${admin.apiURL}/folders/${otherCatalog.folder.id}/test-cases`, { headers: admin.headers }));
  expect(cases.map(item => item.id)).toEqual([otherCatalog.testCase.id]);
});

test('J05: API key lifecycle enforces scopes, project restrictions and revocation', async ({ request, catalog, otherCatalog, admin, createKey }) => {
  // Admin can access both projects, so denial of B demonstrates key restrictions.
  const key = await createKey(admin, [catalog.project.id], ['READ_TEST_CASES']);
  const url = `${admin.apiURL}/test-cases/${catalog.testCase.id}`;
  await test.step('Key can read its allowed project but cannot write or reach B', async () => {
    expect((await request.get(url, { headers: key.headers })).status()).toBe(200);
    expect((await request.patch(url, { headers: key.headers, data: { title: 'Key edit' } })).status()).toBe(403);
    expect((await request.get(`${admin.apiURL}/test-cases/${otherCatalog.testCase.id}`, { headers: key.headers })).status()).toBe(403);
    expect(await data(await request.get(url, { headers: admin.headers }))).toMatchObject({ title: catalog.testCase.title });
  });
  await test.step('Issuer revokes the key; key loses access while bearer access remains', async () => {
    expect((await request.delete(`${admin.apiURL}/users/me/api-keys/${key.id}`, { headers: admin.headers })).status()).toBe(204);
    expect((await request.get(url, { headers: key.headers })).status()).toBe(401);
    expect((await request.get(url, { headers: admin.headers })).status()).toBe(200);
  });
});

test('J06: removing membership invalidates both bearer and previously issued API-key access', async ({ request, catalog, admin, member, createKey }) => {
  const key = await createKey(member, [catalog.project.id], ['READ_TEST_CASES']);
  const url = `${member.apiURL}/test-cases/${catalog.testCase.id}`;
  expect((await request.get(url, { headers: key.headers })).status()).toBe(200);
  expect((await request.delete(`${admin.apiURL}/projects/${catalog.project.id}/members/${member.user.id}`, { headers: admin.headers })).status()).toBe(204);
  expect((await request.get(url, { headers: member.headers })).status()).toBe(403);
  expect((await request.get(url, { headers: key.headers })).status()).toBe(403);
  expect((await request.get(url, { headers: admin.headers })).status()).toBe(200);
});
