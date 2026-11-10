import { randomUUID } from 'node:crypto';
import { expect, test, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

// One project lifecycle; each step asserts its own persisted outcome.
test('J01: project setup, member catalog lifecycle and persisted manual execution', async ({ page, request, baseURL, member }) => {
  test.setTimeout(120_000);
  const { apiURL, headers } = await authenticate(page, request, baseURL!);
  const title = 'Checkout with saved payment';
  const content = 'Scenario: saved payment\n  Given a saved card\n  When I confirm payment\n  Then the order is placed';
  let projectId: number | undefined;
  try {
    await test.step('Admin creates the project through UI', async () => {
      await page.goto('/projects');
      await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'New Project', exact: true }).click();
      await page.getByPlaceholder('My Project').fill(`Migration journey ${randomUUID()}`);
      await page.getByPlaceholder('e.g. CS, CORE').fill(randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase());
      const created = page.waitForResponse(res => res.url() === `${apiURL.replace('localhost', '127.0.0.1')}/projects` && res.request().method() === 'POST');
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      projectId = (await data<{ id: number }>(await created)).id;
    });

    // Membership and tag prerequisites use APIs; the lifecycle uses a regular Member.
    const roles = await data<Array<{ id: number; name: string }>>(await request.get(`${apiURL}/roles`, { headers }));
    const role = roles.find(role => role.name === 'Member');
    expect(role).toBeDefined();
    await data(await request.post(`${apiURL}/projects/${projectId}/members`, {
      headers, data: { userId: member.user.id, roleIds: [role!.id] },
    }));
    const suites = await data<Array<{ id: number }>>(await request.get(`${apiURL}/projects/${projectId}/test-suites`, { headers }));
    await authenticate(page, request, baseURL!, member.sub);
    const folder = await test.step('Member creates a folder through UI and reloads it', async () => {
      await page.goto(`/projects/${projectId}/test-cases`);
      await page.getByRole('complementary').getByRole('combobox').selectOption(String(suites[0].id));
      await page.getByRole('button', { name: 'Add Root Directory', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByPlaceholder('e.g. Authentication').fill('Journey folder');
      const created = page.waitForResponse(res => res.url().endsWith(`/projects/${projectId}/folders`) && res.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Create', exact: true }).click();
      const record = await data<{ id: number; testSuiteId: number }>(await created);
      expect(record.testSuiteId).toBe(suites[0].id);
      await expect(dialog).not.toBeVisible();
      await page.reload();
      await expect(page.getByRole('complementary').getByRole('link', { name: /Journey folder/ })).toBeVisible();
      return record;
    });
    const tag = await data<{ id: number; name: string }>(await request.post(`${apiURL}/projects/${projectId}/tags`, {
      headers: member.headers, data: { name: 'Checkout regression' },
    }));
    const controlFolder = await data<{ id: number }>(await request.post(`${apiURL}/projects/${projectId}/folders`, {
      headers: member.headers, data: { name: 'Filter control', testSuiteId: suites[0].id },
    }));
    await data(await request.post(`${apiURL}/folders/${controlFolder.id}/test-cases`, {
      headers: member.headers, data: { title: 'Unrelated filter control', content: 'Scenario: unrelated control\n  Given different data' },
    }));

    const testCase = await test.step('Member creates a Gherkin case through UI', async () => {
      await page.goto(`/projects/${projectId}/test-cases/new?folderId=${folder.id}`);
      await page.getByPlaceholder('Describe the test case...').fill('Checkout');
      await page.locator('.cm-content[contenteditable=true]').fill('Scenario: checkout\n  Given a cart\n  When I pay\n  Then checkout succeeds');
      const created = page.waitForResponse(res => res.url().includes(`/folders/${folder.id}/test-cases`) && res.request().method() === 'POST');
      await page.getByRole('button', { name: 'Create Test Case', exact: true }).click();
      const record = await data<{ id: number; refId: string }>(await created);
      await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
      return record;
    });

    await test.step('Member edits Gherkin, tags and metadata, then reloads', async () => {
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByPlaceholder('Describe the test case...').fill(title);
      await page.locator('.cm-content[contenteditable=true]').fill(content);
      await page.getByRole('textbox', { name: 'Tags', exact: true }).fill(tag.name);
      await page.getByRole('button', { name: tag.name, exact: true }).click();
      await page.getByRole('textbox', { name: 'Tags', exact: true }).press('Escape');
      await page.getByTestId('metadata-add-field').click();
      await page.getByTestId('metadata-key-0').fill('area');
      await page.getByTestId('metadata-value-0').fill('checkout');
      const saved = page.waitForResponse(res => res.url().endsWith(`/test-cases/${testCase.id}`) && res.request().method() === 'PATCH');
      await page.getByRole('button', { name: 'Update Test Case', exact: true }).click();
      expect((await saved).ok()).toBeTruthy();
      await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await expect(page.getByPlaceholder('Describe the test case...')).toHaveValue(title);
      await expect(page.locator('.cm-content[contenteditable=true]')).toContainText('Given a saved card');
      await expect(page.getByTestId('metadata-value-0')).toHaveValue('checkout');
      expect(await data(await request.get(`${apiURL}/test-cases/${testCase.id}`, { headers: member.headers }))).toMatchObject({
        title, content, tags: [{ id: tag.id }], metadata: [{ key: 'area', value: 'checkout' }],
      });
    });

    await test.step('Edited case is searchable and respects tag/metadata filters', async () => {
      await page.goto(`/projects/${projectId}/test-cases`);
      await page.getByRole('textbox', { name: 'Search test cases', exact: true }).fill(title);
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('main').getByText('Unrelated filter control', { exact: true })).toHaveCount(0);
      await page.getByRole('textbox', { name: 'Search test cases', exact: true }).fill('');
      await page.getByRole('button', { name: 'Advanced Filter', exact: true }).click();
      await page.getByRole('textbox', { name: 'Tags', exact: true }).fill(tag.name);
      await page.getByRole('button', { name: tag.name, exact: true }).click();
      await page.getByRole('textbox', { name: 'Tags', exact: true }).press('Escape');
      await page.getByRole('textbox', { name: 'Metadata key', exact: true }).fill('area');
      await page.getByRole('textbox', { name: 'Metadata value', exact: true }).fill('checkout');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole('main').getByText('Unrelated filter control', { exact: true })).toHaveCount(0);
      const filtered = await data<Array<{ id: number }>>(await request.get(`${apiURL}/projects/${projectId}/test-cases`, {
        headers: member.headers, params: { q: title, tags: tag.name, metadata: JSON.stringify([{ key: 'area', value: 'checkout' }]) },
      }));
      expect(filtered.map(item => item.id)).toEqual([testCase.id]);
      const excluded = await data(await request.get(`${apiURL}/projects/${projectId}/test-cases`, {
        headers: member.headers, params: { metadata: JSON.stringify([{ key: 'area', value: 'missing' }]) },
      }));
      expect(excluded).toEqual([]);
      await page.getByRole('button', { name: 'Remove area: checkout', exact: true }).click();
      await page.getByRole('textbox', { name: 'Metadata key', exact: true }).fill('area');
      await page.getByRole('textbox', { name: 'Metadata value', exact: true }).fill('missing');
      await page.getByRole('button', { name: 'Add', exact: true }).click();
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.getByRole('main').getByText(title, { exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: 'Clear', exact: true }).click();
      await page.getByRole('textbox', { name: 'Search test cases', exact: true }).fill(title);
      await page.getByRole('button', { name: 'Search', exact: true }).click();
      await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
    });

    const run = await test.step('Member creates a manual run through UI and selects the saved case', async () => {
      await page.getByRole('link', { name: 'Test Runs', exact: true }).click();
      await page.getByRole('button', { name: 'New Test Run', exact: true }).click();
      await page.getByTestId('test-run-type-manual').click();
      await page.getByTestId('test-run-form-name').fill('Journey manual run');
      const folderToggle = page.getByTestId(`testcase-selector-folder-${folder.id}-toggle`);
      if (await folderToggle.getAttribute('aria-label') === 'Expand folder') await folderToggle.click();
      const selection = page.getByTestId(`testcase-selector-tc-${testCase.id}`);
      await selection.check();
      await expect(selection).toBeChecked();
      const created = page.waitForResponse(res => res.url().endsWith(`/projects/${projectId}/test-runs`) && res.request().method() === 'POST');
      await page.getByTestId('test-run-form-submit').click();
      const record = await data<{ id: number; items: Array<{ testCaseId: number }> }>(await created);
      expect(record.items.map(item => item.testCaseId)).toEqual([testCase.id]);
      await page.waitForURL(`**/projects/${projectId}/test-runs/${record.id}`);
      await page.reload();
      await expect(page.getByRole('main').getByText(title, { exact: true }).first()).toBeVisible();
      return record;
    });

    await test.step('Member records manual step evidence and verdict, then reloads both', async () => {
      const detail = await data<{ items: Array<{ id: number }> }>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }));
      const item = detail.items[0];
      await page.goto(`/projects/${projectId}/test-runs/${run.id}/test-cases/${testCase.id}?item=${item.id}`);
      for (let step = 0; step < 3; step++) {
        const saved = page.waitForResponse(res => res.url().includes(`/runs/${run.id}/items/${item.id}`) && res.request().method() === 'PATCH');
        await page.getByTestId(`step-status-${item.id}-${step}-passed`).click();
        expect((await saved).ok()).toBeTruthy();
        await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText(`${step + 1}/3 steps`);
      }
      await page.reload();
      await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText('3/3 steps');
      // Step evidence and the explicit scenario verdict are independent.
      const saved = page.waitForResponse(res => res.url().includes(`/runs/${run.id}/items/${item.id}`) && res.request().method() === 'PATCH');
      await page.getByTestId(`item-status-${item.id}`).click();
      await page.getByRole('button', { name: 'Passed', exact: true }).click();
      expect((await saved).ok()).toBeTruthy();
      await expect(page.getByTestId(`item-status-${item.id}`)).toContainText('Passed');
      await page.reload();
      await expect(page.getByTestId(`item-status-${item.id}`)).toContainText('Passed');
      const persisted = await data<{ status: string; items: Array<{ executionStatus: string }> }>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }));
      expect(persisted.items[0]).toMatchObject({ executionStatus: 'passed' });
      expect(persisted.status).toBe('completed');
    });

    await test.step('Member cancels deletion, then moves the case to Trash through UI and reloads the empty folder', async () => {
      await page.goto(`/projects/${projectId}/test-cases/${testCase.id}`);
      await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Delete test case?' });
      await expect(dialog).toBeVisible();
      await dialog.getByTestId('confirm-dialog-cancel').click();
      await expect(dialog).not.toBeVisible();
      expect((await request.get(`${apiURL}/test-cases/${testCase.id}`, { headers: member.headers })).status()).toBe(200);
      await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click();
      // The case is in a test run, so #214 Trash requires typing its refId before the server accepts it.
      await expect(dialog.getByTestId('delete-impact-warning')).toBeVisible();
      await expect(dialog.getByTestId('confirm-dialog-confirm')).toBeDisabled();
      await dialog.getByTestId('delete-confirm-input').fill(testCase.refId);
      const removed = page.waitForResponse(res => res.url().endsWith(`/projects/${projectId}/test-cases/trash`) && res.request().method() === 'POST');
      await dialog.getByTestId('confirm-dialog-confirm').click();
      expect((await removed).ok()).toBeTruthy();
      await page.waitForURL(`**/projects/${projectId}/test-cases`);
      await page.goto(`/projects/${projectId}/folders/${folder.id}`);
      await page.reload();
      await expect(page.getByRole('main').getByText('No test cases in this folder yet.', { exact: true })).toBeVisible();
      await expect(page.getByRole('main').getByText(title, { exact: true })).toHaveCount(0);
      // A trashed case has no resolvable project, so authorization fails closed.
      expect((await request.get(`${apiURL}/test-cases/${testCase.id}`, { headers: member.headers })).status()).toBe(403);
    });
  } finally {
    if (projectId) expect((await request.delete(`${apiURL}/projects/${projectId}`, { headers })).ok()).toBeTruthy();
  }
});
