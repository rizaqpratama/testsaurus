import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

test('J16: browse deterministic Cucumber Studio source, preview selection and import into a chosen destination through UI', async ({ page, request, baseURL, catalog, member }) => {
  await authenticate(page, request, baseURL!, member.sub);
  const suites = await data<Array<{ id: number }>>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-suites`, { headers: member.headers }));
  await test.step('Browse remote fixture and review both selected scenarios', async () => {
    await page.goto(`/projects/${catalog.project.id}/cucumber-import`);
    await page.locator('#cucumberProjectId').fill('e2e-browser-v1');
    await page.getByRole('button', { name: 'Browse', exact: true }).click();
    await expect(page.getByText('Imported browser payment', { exact: true })).toBeVisible();
    await expect(page.getByText('Imported browser refund', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Select page', exact: true }).click();
    await page.getByRole('button', { name: 'Review selected (2)', exact: true }).click();
    await expect(page.getByText('2 scenarios selected for import', { exact: true })).toBeVisible();
    await page.locator('#testSuiteId').selectOption(String(suites[0].id));
    await page.getByRole('radio', { name: /New folder/ }).check();
    await page.getByPlaceholder('e.g. hub/global inbound/normal').fill('Browser imports/Reviewed');
    await expect(page.getByText('Reviewed', { exact: true })).toBeVisible();
  });
  await test.step('Import through the browser and inspect real persisted catalog after reload', async () => {
    const imported = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/cucumber-import`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Import 2 test cases', exact: true }).click();
    expect(await data(await imported)).toMatchObject({ imported: 2, skipped: 0, failures: [] });
    await expect(page.getByText('Import complete', { exact: true })).toBeVisible();
    const cases = await data<Array<{ id: number; title: string; content: string; folderId: number }>>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: member.headers }));
    const importedCase = cases.find(item => item.title === 'Imported browser payment')!;
    expect(importedCase.content).toContain('the payment is accepted');
    const folder = await data<{ name: string; parentId: number | null }>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders/${importedCase.folderId}`, { headers: member.headers }));
    expect(folder.name).toBe('Payments');
    let ancestor = folder;
    // Root selection retains each source folder name under the chosen custom destination.
    for (const name of ['Reviewed', 'Browser imports']) {
      expect(ancestor.parentId).not.toBeNull();
      ancestor = await data<{ name: string; parentId: number | null }>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders/${ancestor.parentId}`, { headers: member.headers }));
      expect(ancestor.name).toBe(name);
    }
    expect(ancestor.parentId).toBeNull();
    await page.goto(`/projects/${catalog.project.id}/folders/${importedCase.folderId}`);
    await page.reload();
    await expect(page.getByText('Imported browser payment', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('Imported browser refund', { exact: true }).first()).toBeVisible();
  });
});
