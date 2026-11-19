import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type ReviewCase = { id: number; runCount: number; runs: Array<{ id: number }> };
type Promotion = { results: Array<{ id: number; status: string }> };

test('J26: stale and multiple-run review queues preserve project membership and promote once with audit attribution', async ({ page, request, baseURL, catalog, otherCatalog, admin, member, reader, outsider }) => {
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  const runIds: number[] = [];
  for (const name of ['Review run alpha', 'Review run beta']) {
    const run = await data<{ id: number }>(await request.post(`${base}/test-runs`, {
      headers: member.headers, data: { name, executionMode: 'automated', testCaseIds: [catalog.testCase.id], executionLayout: {
        planKey: 'e2e-review', planEnv: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
        jobs: [{ name: 'Review fixture', phase: 'P0', env: [{ key: 'NV_SYSTEM_ID', value: 'fixture' }, { key: 'NV_QA_TEST_DATA', value: 'fixture.yaml' }], assignments: [{ testCaseId: catalog.testCase.id }] }],
      } },
    }));
    runIds.push(run.id);
  }
  await data(await request.put(`${base}/dashboard-automation-test-runs`, { headers: admin.headers, data: { testRunIds: runIds } }));
  await data(await request.patch(`${member.apiURL}/test-cases/${catalog.testCase.id}`, { headers: member.headers, data: { automationTestCoverage: 'stale' } }));
  await test.step('Reader inspects both review queues and their linked runs through UI without promotion controls', async () => {
    await authenticate(page, request, baseURL!, reader.sub);
    await page.goto(`/projects/${catalog.project.id}/review-anomaly/stale`);
    const review = page.getByRole('region', { name: 'Review cases', exact: true });
    const row = review.getByRole('row').filter({ hasText: catalog.testCase.title });
    await expect(row).toBeVisible();
    await expect(review.getByRole('button', { name: 'Promote selected to Auto', exact: true })).toHaveCount(0);
    await row.getByRole('button', { name: /Inspect 2 automated runs/ }).click();
    for (const name of ['Review run alpha', 'Review run beta']) await expect(review.getByRole('link', { name, exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Test Cases in Multiple Measured Runs', exact: true }).click();
    await expect(review.getByRole('row').filter({ hasText: catalog.testCase.title })).toBeVisible();
    await review.getByRole('button', { name: /Inspect 2 measured runs/ }).click();
    for (const name of ['Review run alpha', 'Review run beta']) await expect(review.getByRole('link', { name, exact: true })).toBeVisible();
    expect((await request.post(`${base}/review-anomaly/stale/promote`, { headers: reader.headers, data: { ids: [catalog.testCase.id] } })).status()).toBe(403);
    expect((await request.get(`${base}/review-anomaly/stale`, { headers: outsider.headers })).status()).toBe(403);
  });
  await test.step('Member promotes the selected stale case through UI and reloads the updated queue', async () => {
    await authenticate(page, request, baseURL!, member.sub);
    await page.goto(`/projects/${catalog.project.id}/review-anomaly/stale`);
    const review = page.getByRole('region', { name: 'Review cases', exact: true });
    const row = review.getByRole('row').filter({ hasText: catalog.testCase.title });
    await row.getByRole('checkbox').check();
    const promoted = page.waitForResponse(response => response.url().endsWith('/review-anomaly/stale/promote') && response.request().method() === 'POST');
    await review.getByRole('button', { name: 'Promote selected to Auto', exact: true }).click();
    expect(await data<Promotion>(await promoted)).toMatchObject({ results: [{ id: catalog.testCase.id, status: 'success' }] });
    await page.reload();
    await expect(review.getByRole('row').filter({ hasText: catalog.testCase.title })).toHaveCount(0);
    expect(await data(await request.get(`${member.apiURL}/test-cases/${catalog.testCase.id}`, { headers: member.headers }))).toMatchObject({ automationTestCoverage: 'auto' });
    const audit = await data<Array<{ actorId: number; diff: { changes?: { automationTestCoverage?: { new: string } } } }>>(await request.get(`${base}/audit-logs?entityType=TestCase&entityId=${catalog.testCase.id}`, { headers: reader.headers }));
    const transitions = audit.filter(entry => entry.diff.changes?.automationTestCoverage?.new === 'auto');
    expect(transitions).toHaveLength(1);
    expect(transitions[0].actorId).toBe(member.user.id);
  });
  await test.step('Replay and foreign-ID HTTP security checks preserve the completed UI outcome', async () => {
    const replay = await data<Promotion>(await request.post(`${base}/review-anomaly/stale/promote`, { headers: member.headers, data: { ids: [catalog.testCase.id, otherCatalog.testCase.id] } }));
    expect(replay.results).toEqual([expect.objectContaining({ id: catalog.testCase.id, status: 'skipped' }), expect.objectContaining({ id: otherCatalog.testCase.id, status: 'skipped' })]);
    expect(await data(await request.get(`${admin.apiURL}/test-cases/${otherCatalog.testCase.id}`, { headers: admin.headers }))).toMatchObject({ title: otherCatalog.testCase.title });
  });
});
