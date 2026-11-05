import { expect, test } from '@playwright/test';
import { authenticate } from '../src/auth-fixture';

// UI writes are real API requests against the isolated database, with real JWT/JWKS.
test('authenticated catalog create/edit/read/delete and persisted manual execution', async ({ page, request, baseURL, browser }) => {
  test.setTimeout(120_000);
  const { apiURL, headers } = await authenticate(page, request, baseURL!);
  const name = `Migration smoke ${Date.now()}`;
  let projectId: number | undefined;
  try {
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'New Project', exact: true }).click();
    await page.getByPlaceholder('My Project').fill(name);
    await page.getByPlaceholder('e.g. CS, CORE').fill('E2E');
    const projectCreated = page.waitForResponse((res) => res.url() === `${apiURL.replace('localhost', '127.0.0.1')}/projects` && res.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    const projectResponse = await projectCreated;
    expect(projectResponse.ok(), await projectResponse.text()).toBeTruthy();
    projectId = (await projectResponse.json()).data.id;
    const suites = await request.get(`${apiURL}/projects/${projectId}/test-suites`, { headers });
    expect(suites.ok(), await suites.text()).toBeTruthy();
    const suite = (await suites.json()).data[0];
    const folderResponse = await request.post(`${apiURL}/projects/${projectId}/folders`, { headers, data: { name: 'Smoke folder', testSuiteId: suite.id } });
    expect(folderResponse.ok(), await folderResponse.text()).toBeTruthy();
    const folder = (await folderResponse.json()).data;
    await page.goto(`/projects/${projectId}/test-cases/new?folderId=${folder.id}`);
    await page.getByPlaceholder('Describe the test case...').fill('Smoke checkout');
    await page.locator('.cm-content[contenteditable=true]').fill('Scenario: checkout\n  Given a cart\n  When I pay\n  Then checkout succeeds');
    const caseCreated = page.waitForResponse((res) => res.url().includes(`/folders/${folder.id}/test-cases`) && res.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create Test Case', exact: true }).click();
    const created = await caseCreated;
    expect(created.ok(), await created.text()).toBeTruthy();
    const testCase = (await created.json()).data;
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByPlaceholder('Describe the test case...').fill('Smoke checkout updated');
    const caseUpdated = page.waitForResponse((res) => res.url().endsWith(`/test-cases/${testCase.id}`) && res.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Update Test Case', exact: true }).click();
    expect((await caseUpdated).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByText('Smoke checkout updated', { exact: true }).first()).toBeVisible();

    const runResponse = await request.post(`${apiURL}/projects/${projectId}/test-runs`, { headers,
      data: { name: 'Smoke manual run', executionMode: 'manual', testSuiteId: suite.id, testCaseIds: [testCase.id] } });
    expect(runResponse.ok(), await runResponse.text()).toBeTruthy();
    const run = (await runResponse.json()).data;
    const detail = await request.get(`${apiURL}/test-runs/${run.id}`, { headers });
    const item = (await detail.json()).data.items[0];
    await page.goto(`/projects/${projectId}/test-runs/${run.id}/test-cases/${testCase.id}?item=${item.id}`);
    for (let step = 0; step < 3; step++) {
      const saved = page.waitForResponse((res) => res.url().includes(`/runs/${run.id}/items/${item.id}`) && res.request().method() === 'PATCH');
      await page.getByTestId(`step-status-${item.id}-${step}-passed`).click();
      expect((await saved).ok()).toBeTruthy();
      await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText(`${step + 1}/3 steps`);
    }
    await page.reload();
    await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText('3/3 steps');
    // Step evidence and the explicit scenario verdict are independent for manual runs.
    const verdictSaved = page.waitForResponse((res) => res.url().includes(`/runs/${run.id}/items/${item.id}`) && res.request().method() === 'PATCH');
    await page.getByTestId(`item-status-${item.id}`).click();
    await page.getByRole('button', { name: 'Passed', exact: true }).click();
    expect((await verdictSaved).ok()).toBeTruthy();
    await expect(page.getByTestId(`item-status-${item.id}`)).toContainText('Passed');
    await page.reload();
    await expect(page.getByTestId(`item-status-${item.id}`)).toContainText('Passed');
    const persisted = await request.get(`${apiURL}/test-runs/${run.id}`, { headers });
    expect((await persisted.json()).data.items[0]).toMatchObject({ executionStatus: 'passed' });

    const outsider = await browser.newContext();
    try {
      const other = await authenticate(await outsider.newPage(), request, baseURL!, 'auth0|e2e-outsider');
      const denied = await request.get(`${apiURL}/projects/${projectId}/test-cases`, { headers: other.headers });
      expect(denied.status()).toBe(403);
    } finally { await outsider.close(); }
    const removed = await request.delete(`${apiURL}/test-cases/${testCase.id}`, { headers });
    expect(removed.ok(), await removed.text()).toBeTruthy();
    await page.goto(`/projects/${projectId}/folders/${folder.id}`);
    await expect(page.getByRole('main').getByText('No test cases in this folder yet.', { exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByText('Smoke checkout updated', { exact: true })).toHaveCount(0);
    // A deleted case has no resolvable owning project, so the scope guard fails closed.
    expect((await request.get(`${apiURL}/test-cases/${testCase.id}`, { headers })).status()).toBe(403);
  } finally {
    if (projectId) {
      const removed = await request.delete(`${apiURL}/projects/${projectId}`, { headers });
      expect(removed.ok(), await removed.text()).toBeTruthy();
    }
  }
});
