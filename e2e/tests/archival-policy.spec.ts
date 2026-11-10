import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { ageOwnedRun } from '../src/lifecycle-fixture';

type Policy = { id: string; name: string; isEnabled: boolean; olderThanDays: number };
type Execution = { id: string; status: string; result: { matchedCount: number; deletedCount: number; skippedCount: number } };

test('J27: archival policy deletes only eligible old runs, records history, repeats safely and enforces project scope', async ({ page, request, baseURL, catalog, otherCatalog, admin, reader, createKey }) => {
  const { apiURL, headers } = admin;
  const createRun = async (projectId: number, testCaseId: number, name: string) => data<{ id: number }>(await request.post(`${apiURL}/projects/${projectId}/test-runs`, { headers, data: { name, executionMode: 'manual', testCaseIds: [testCaseId] } }));
  const old = await createRun(catalog.project.id, catalog.testCase.id, 'E2E archive candidate');
  const recent = await createRun(catalog.project.id, catalog.testCase.id, 'E2E archive candidate');
  const excluded = await createRun(catalog.project.id, catalog.testCase.id, 'E2E retained control');
  const foreign = await createRun(otherCatalog.project.id, otherCatalog.testCase.id, 'E2E archive candidate');
  for (const [projectId, runId] of [[catalog.project.id, old.id], [catalog.project.id, excluded.id], [otherCatalog.project.id, foreign.id]]) ageOwnedRun(projectId, runId);
  const url = `${apiURL}/projects/${catalog.project.id}/test-run-archival-policies`;
  await authenticate(page, request, baseURL!);
  let policy: Policy;
  await test.step('Create and edit a disabled retention policy through UI', async () => {
    await page.goto(`/projects/${catalog.project.id}/settings/archival`);
    await page.getByRole('button', { name: 'Add Policy', exact: true }).click();
    await page.getByLabel('Policy name', { exact: true }).fill('E2E retention policy');
    await page.getByLabel('Cron expression', { exact: true }).fill('0 0 * * *');
    await page.getByLabel('Older than days', { exact: true }).fill('30');
    await page.getByLabel('Name filter', { exact: true }).selectOption('matches');
    await page.getByLabel('Name pattern', { exact: true }).fill('^E2E archive candidate$');
    await page.getByLabel('Execution mode', { exact: true }).selectOption('manual');
    await page.getByLabel('Enabled', { exact: true }).uncheck();
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/test-run-archival-policies`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save Policy', exact: true }).click();
    policy = await data<Policy>(await created);
    expect(policy).toMatchObject({ isEnabled: false, olderThanDays: 30 });
    await page.reload();
    await expect(page.getByRole('heading', { name: 'E2E retention policy', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Policy name', { exact: true }).fill('E2E retention policy reviewed');
    const edited = page.waitForResponse(response => response.url().endsWith(`/test-run-archival-policies/${policy.id}`) && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Save Policy', exact: true }).click();
    expect((await edited).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'E2E retention policy reviewed', exact: true })).toBeVisible();
  });
  await test.step('Unauthorized and foreign-policy HTTP security checks cannot trigger or delete this policy', async () => {
    expect((await request.post(`${url}/${policy.id}/trigger`, { headers: reader.headers })).status()).toBe(403);
    const key = await createKey(admin, [otherCatalog.project.id], ['MANAGE_TEST_RUN_ARCHIVAL']);
    const disguised = `${apiURL}/projects/${otherCatalog.project.id}/test-run-archival-policies/${policy.id}`;
    expect((await request.post(`${disguised}/trigger`, { headers: key.headers })).status()).toBe(404);
    expect((await request.delete(disguised, { headers: key.headers })).status()).toBe(404);
    expect((await request.patch(`${url}/${policy.id}`, { headers, data: { olderThanDays: 0 } })).status()).toBe(400);
  });
  await test.step('Trigger archival through UI and inspect deletion counts and retained control runs', async () => {
    const completed = page.waitForResponse(response => response.url().endsWith(`/test-run-archival-policies/${policy.id}/trigger`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Run Now', exact: true }).click();
    const execution = await data<Execution>(await completed);
    expect(execution).toMatchObject({ status: 'completed', result: { matchedCount: 1, deletedCount: 1, skippedCount: 0 } });
    await expect(page.getByText('Deleted 1 of 1 matched', { exact: true })).toBeVisible();
    const remaining = await data<Array<{ id: number }>>(await request.get(`${apiURL}/projects/${catalog.project.id}/test-runs`, { headers }));
    expect(remaining.map(run => run.id).sort()).toEqual([recent.id, excluded.id].sort());
    expect((await request.get(`${apiURL}/test-runs/${foreign.id}`, { headers })).status()).toBe(200);
    const repeated = page.waitForResponse(response => response.url().endsWith(`/test-run-archival-policies/${policy.id}/trigger`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Run Now', exact: true }).click();
    expect(await data<Execution>(await repeated)).toMatchObject({ status: 'completed', result: { matchedCount: 0, deletedCount: 0 } });
    await expect(page.getByText('Deleted 0 of 0 matched', { exact: true })).toBeVisible();
    expect(await data<Execution[]>(await request.get(`${url}/${policy.id}/executions`, { headers }))).toHaveLength(2);
  });
  await test.step('Cancel deletion, then confirm it through UI and reject later triggers', async () => {
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByTestId('confirm-dialog-cancel').click();
    expect(await data<Policy[]>(await request.get(url, { headers }))).toHaveLength(1);
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const deleted = page.waitForResponse(response => response.url().endsWith(`/test-run-archival-policies/${policy.id}`) && response.request().method() === 'DELETE');
    await page.getByTestId('confirm-dialog-confirm').click();
    expect((await deleted).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'E2E retention policy reviewed', exact: true })).toHaveCount(0);
    expect((await request.post(`${url}/${policy.id}/trigger`, { headers })).status()).toBe(404);
  });
});
