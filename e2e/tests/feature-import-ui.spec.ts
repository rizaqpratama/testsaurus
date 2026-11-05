import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { fileURLToPath } from 'node:url';

test('J29: QA feature import: upload a local feature file in UI, reload scenarios and verify tags, background and outline', async ({ page, request, baseURL, catalog, member }) => {
  await authenticate(page, request, baseURL!, member.sub);
  await test.step('Upload the feature file through the folder import dialog', async () => {
    await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
    await page.getByRole('button', { name: 'Actions', exact: true }).click();
    await page.getByRole('button', { name: 'Import .feature', exact: true }).click();
    const picker = page.getByRole('dialog', { name: 'Import .feature file', exact: true });
    await picker.locator('input[type=file]').setInputFiles(fileURLToPath(new URL('../fixtures/features/checkout.feature', import.meta.url)));
    const complete = page.getByRole('dialog', { name: 'Import complete', exact: true });
    await expect(complete).toContainText('2 test cases imported successfully');
    await complete.getByRole('button', { name: 'Close', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('main').getByText('Customer pays by card', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('main').getByText('Customer pays with <method>', { exact: true }).first()).toBeVisible();
  });
  await test.step('Open imported cases in UI and check persisted content and import metadata', async () => {
    const cases = await data<Array<{ id: number; title: string; content: string; tags: Array<{ name: string }> }>>(await request.get(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers }));
    const card = cases.find(item => item.title === 'Customer pays by card')!;
    const outline = cases.find(item => item.title === 'Customer pays with <method>')!;
    expect(card.tags.map(tag => tag.name)).toEqual(expect.arrayContaining(['qa-import', 'card']));
    expect(outline.tags.map(tag => tag.name)).toEqual(expect.arrayContaining(['qa-import', 'wallet']));
    expect(outline.content).toContain('| wallet | accepted |');
    const folder = await data<{ background: string }>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders/${catalog.folder.id}`, { headers: member.headers }));
    expect(folder.background).toContain('Given the shop is open');
    await page.goto(`/projects/${catalog.project.id}/test-cases/${card.id}`);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.locator('.cm-content[contenteditable=true]')).toContainText('When the customer pays by card');
    await page.goto(`/projects/${catalog.project.id}/test-cases/${outline.id}`);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.locator('.cm-content[contenteditable=true]')).toContainText('Scenario Outline: Customer pays with <method>');
    await expect(page.locator('.cm-content[contenteditable=true]')).toContainText('declined');
  });
});
