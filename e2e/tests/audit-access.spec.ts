import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type AuditRecord = { entityType: string; entityId: number; projectId: number; action: string; actorId: number | null; actorSub: string | null; diff: Record<string, unknown> };
type ActorRecord = { createdBy: { name: string; email: string | null } | null; updatedBy: { name: string; email: string | null } | null };

test('J19: project audit reader sees the acting member event and outsider is denied', async ({ page, request, baseURL, catalog, member, reader, outsider }) => {
  await authenticate(page, request, baseURL!, member.sub);
  let created: { id: number; title: string };
  await test.step('Member creates the audited business change through the browser', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-cases/new?folderId=${catalog.folder.id}`);
    await page.getByPlaceholder('Describe the test case...').fill('Audited member change');
    await page.locator('.cm-content[contenteditable=true]').fill('Scenario: audit event\n Given an audit reader');
    const response = page.waitForResponse(response => response.url().endsWith(`/folders/${catalog.folder.id}/test-cases`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create Test Case', exact: true }).click();
    created = await data(await response);
  });
  const logsURL = `${member.apiURL}/projects/${catalog.project.id}/audit-logs`;
  await test.step('Authorized reader identifies the project, action, entity and actor', async () => {
    await authenticate(page, request, baseURL!, reader.sub);
    await page.goto(`/projects/${catalog.project.id}/test-cases/${created.id}`);
    await page.reload();
    await page.getByRole('button', { name: 'Change History', exact: true }).click();
    await expect(page.getByText('Created test case', { exact: true })).toBeVisible();
    await expect(page.getByText(member.sessionUser.name, { exact: true }).first()).toBeVisible();
    const result = await data<AuditRecord[]>(await request.get(`${logsURL}?entityType=TestCase&entityId=${created.id}`, { headers: reader.headers }));
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({
      entityType: 'TestCase', entityId: created.id, projectId: catalog.project.id, action: 'created', actorId: member.user.id, actorSub: member.sub,
    })]));
    const actors = await data<ActorRecord>(await request.get(`${logsURL}/actors?entityType=TestCase&entityId=${created.id}`, { headers: reader.headers }));
    expect(actors.createdBy).toMatchObject({ email: member.sessionUser.email });
  });

  await test.step('Outsider cannot read audit events or actor attribution', async () => {
    expect((await request.get(logsURL, { headers: outsider.headers })).status()).toBe(403);
    expect((await request.get(`${logsURL}/actors?entityType=TestCase&entityId=${created.id}`, { headers: outsider.headers })).status()).toBe(403);
    expect(await data<{ title: string }>(await request.get(`${member.apiURL}/test-cases/${created.id}`, { headers: member.headers }))).toMatchObject({ title: created.title });
  });
});
