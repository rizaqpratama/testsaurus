import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Case = { id: number; title: string; content: string; folderId: number; priority: string };

test('J22: generate, reject, regenerate, edit and save the returned proposal through the browser', async ({ page, request, baseURL, catalog, member, reader, outsider }) => {
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  const profile = await data<{ id: number }>(await request.post(`${base}/generation-profiles`, { headers: member.headers, data: { name: 'E2E strict BDD', content: 'Use concise Given When Then scenarios.' } }));
  const casesURL = `${member.apiURL}/folders/${catalog.folder.id}/test-cases`;
  const before = await data<Case[]>(await request.get(casesURL, { headers: member.headers }));
  await authenticate(page, request, baseURL!, member.sub);
  const dialog = page.getByRole('dialog', { name: /Generate Test Cases from AC/ });
  const generate = async () => {
    await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
    await page.getByRole('button', { name: 'Actions', exact: true }).click();
    await page.getByRole('button', { name: 'Generate', exact: true }).click();
    await dialog.getByPlaceholder('e.g. PROJ-123').fill('E2E-123');
    await dialog.getByRole('button', { name: 'Fetch', exact: true }).click();
    await expect(dialog).toContainText('Accept eligible checkout orders');
    await dialog.locator('select').nth(0).selectOption(String(catalog.folder.id));
    await dialog.locator('select').nth(1).selectOption(String(profile.id));
    await dialog.getByRole('button', { name: '✦ Generate', exact: true }).click();
    await expect(dialog).toContainText('1 scenario generated');
    await expect(dialog.locator('input[type=text]')).toHaveValue('Generated checkout is accepted');
  };
  await test.step('Generate a proposal in UI, deselect it and dismiss without creating cases', async () => {
    await generate();
    expect(await data<Case[]>(await request.get(casesURL, { headers: member.headers }))).toHaveLength(before.length);
    await dialog.getByRole('button', { name: 'Deselect all', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Create 0 test cases', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: '← Back', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await data<Case[]>(await request.get(casesURL, { headers: member.headers }))).toHaveLength(before.length);
  });
  let saved: Case;
  let editedContent: string;
  await test.step('Regenerate, edit the returned title/steps/priority and save from the review UI', async () => {
    await generate();
    const originalTitle = await dialog.locator('input[type=text]').inputValue();
    await dialog.locator('input[type=text]').fill(`${originalTitle} reviewed`);
    await dialog.getByRole('button', { name: 'Show steps ▼', exact: true }).click();
    const originalContent = await dialog.getByRole('textbox').last().inputValue();
    editedContent = `${originalContent}\n  And a checkout receipt is available`;
    await dialog.locator('textarea').fill(editedContent);
    await dialog.getByRole('button', { name: 'critical', exact: true }).click();
    const created = page.waitForResponse(response => response.url().endsWith(`/folders/${catalog.folder.id}/test-cases`) && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Create 1 test case', exact: true }).click();
    saved = await data<Case>(await created);
    await expect(dialog).toContainText('Created 1 test case');
    await dialog.getByRole('link', { name: `${originalTitle} reviewed`, exact: true }).click();
    await page.waitForURL(`**/projects/${catalog.project.id}/test-cases/${saved.id}`);
    await page.reload();
    await expect(page.getByRole('main').getByText(saved.title, { exact: true }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.locator('.cm-content[contenteditable=true]')).toContainText('And a checkout receipt is available');
  });
  await test.step('Reloaded data matches the reviewed proposal exactly and retains project access', async () => {
    const cases = await data<Case[]>(await request.get(casesURL, { headers: member.headers }));
    expect(cases).toHaveLength(before.length + 1);
    expect(cases.find(item => item.id === saved.id)).toMatchObject({ title: 'Generated checkout is accepted reviewed', content: editedContent, priority: 'critical', folderId: catalog.folder.id });
    expect((await request.get(`${member.apiURL}/test-cases/${saved.id}`, { headers: reader.headers })).status()).toBe(200);
    expect((await request.get(`${member.apiURL}/test-cases/${saved.id}`, { headers: outsider.headers })).status()).toBe(403);
  });
});
