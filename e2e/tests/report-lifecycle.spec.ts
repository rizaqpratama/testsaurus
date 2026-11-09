import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { seedLocalReportExecution } from '../src/report-fixture';

const FAILURE_UUID = '22222222-2222-4222-8222-222222222222';
type Artifact = { id: number; originalName: string; storedName: string };
type Run = {
  id: number; status: string;
  currentExecution: { id: number; executionIndex: number; trigger: string; commit: string | null; githubActorUserId: number | null };
  items: Array<{ id: number; testCaseId: number; executionStatus: string; artifacts: Artifact[] }>;
};
type Overview = { status: string; generationId: string | null; revision: number | null; summary: { total: number; passed: number; failed: number; skipped: number; error: number } };
type Node = { kind: string; name: string; outcome?: string; mappingState?: string; children?: Node[] };
type Detail = { name: string; outcome: string; mappingState: string; testCaseId: number; attachments: Array<{ id: string; name: string }> };
const flatten = (nodes: Node[]): Node[] => nodes.flatMap(node => node.kind === 'scenario' ? [node] : flatten(node.children ?? []));

test('J09: local result archive becomes reports and protected artifacts, replays once and preserves build history', async ({ page, request, baseURL, catalog, member, reader, outsider, createKey, browser }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const secondCase = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Report failure', content: 'Scenario: declined payment\n  Given a cart\n  When I pay\n  Then the card is declined' },
  }));
  const ids = [catalog.testCase.id, secondCase.id];
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers,
    data: {
      name: 'Local report lifecycle', executionMode: 'automated', testCaseIds: ids,
      executionLayout: {
        planKey: 'local-fixture', planEnv: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
        jobs: [{ name: 'Local fixture', phase: 'P0', env: [{ key: 'NV_SYSTEM_ID', value: 'fixture' }, { key: 'NV_QA_TEST_DATA', value: 'fixture.yaml' }], assignments: ids.map(testCaseId => ({ testCaseId })) }],
      },
    },
  }));
  seedLocalReportExecution(catalog.project.id, run.id, run.currentExecution.id);
  const key = await createKey(member, [catalog.project.id], ['EXECUTE_TEST_RUNS']);
  const reportPath = `/projects/${catalog.project.id}/test-runs/${run.id}/reports`;
  const mixed = await readFile(new URL('../fixtures/reports/v1/mixed.zip', import.meta.url));
  const recovered = await readFile(new URL('../fixtures/reports/v1/recovered.zip', import.meta.url));
  const expectedBytes = await readFile(new URL('../fixtures/reports/v1/payment-log.txt', import.meta.url));
  const firstKey = `J09-${randomUUID()}`;
  const ingest = async (buffer: Buffer, executionId: number, idempotencyKey: string) => data<Run>(await request.post(`${apiURL}/runs/ingest?runId=${run.id}`, {
    headers: { ...key.headers, 'x-idempotency-key': idempotencyKey },
    multipart: { runId: String(run.id), executionId: String(executionId), file: { name: 'reports.zip', mimeType: 'application/zip', buffer } },
  }));
  const overview = (build: number) => request.get(`${apiURL}${reportPath}?build=${build}`, { headers: reader.headers }).then(response => data<Overview>(response));
  const waitForReport = async (build: number) => {
    await expect.poll(async () => {
      const report = await overview(build);
      // Ingest queues generation asynchronously; no generation yet is transient.
      if (report.generationId) expect(['failed', 'unavailable']).not.toContain(report.status);
      return report.status;
    }, { timeout: 30_000, intervals: [250, 500, 1000] }).toBe('ready');
    return overview(build);
  };
  const readRun = (executionId = run.currentExecution.id) => request.get(`${apiURL}/test-runs/${run.id}?executionId=${executionId}`, { headers: reader.headers }).then(response => data<Run>(response));
  let detail: Detail;
  let artifact: Artifact;
  let originalReport: Overview;

  await test.step('API-key ingest applies known outcomes and generates a populated native report', async () => {
    const ingested = await ingest(mixed, run.currentExecution.id, firstKey);
    expect(ingested.status).toBe('failed');
    expect(ingested.currentExecution).toMatchObject({ trigger: 'github', commit: null, githubActorUserId: null });
    expect(Object.fromEntries(ingested.items.map(item => [item.testCaseId, item.executionStatus]))).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'failed' });
    originalReport = await waitForReport(1);
    expect(originalReport.summary).toEqual({ total: 2, passed: 1, failed: 1, skipped: 0, error: 0 });
    detail = await data<Detail>(await request.get(`${apiURL}${reportPath}/scenarios/${FAILURE_UUID}?build=1`, { headers: reader.headers }));
    expect(detail).toMatchObject({ name: 'Report failure', outcome: 'failed', mappingState: 'matched', testCaseId: secondCase.id });
    expect(detail.attachments).toHaveLength(1);
    const failed = ingested.items.find(item => item.testCaseId === secondCase.id)!;
    expect(failed.artifacts).toHaveLength(1);
    artifact = failed.artifacts[0];
  });

  await authenticate(page, request, baseURL!, reader.sub);
  await test.step('Overview and all three report views show seeded data and the failure deep link survives reload', async () => {
    await page.goto(`${reportPath}?build=1`);
    await expect(page.getByTestId('report-overview')).toContainText('Total scenarios: 2');
    await expect(page.getByTestId('report-overview').getByRole('button', { name: /^passed\s*1$/i })).toBeVisible();
    await expect(page.getByTestId('report-overview').getByRole('button', { name: /^failed\s*1$/i })).toBeVisible();
    for (const [view, label, endpoint] of [['suites', 'Suites', 'scenarios'], ['behaviors', 'Behaviors', 'behaviors'], ['packages', 'Packages', 'packages']]) {
      const tree = await data<{ total: number; nodes: Node[] }>(await request.get(`${apiURL}${reportPath}/${endpoint}?build=1`, { headers: reader.headers }));
      expect(tree.total).toBe(2);
      expect(flatten(tree.nodes).map(node => ({ name: node.name, outcome: node.outcome, mappingState: node.mappingState })).sort((a, b) => a.name.localeCompare(b.name))).toEqual([
        { name: 'Original checkout', outcome: 'passed', mappingState: 'matched' }, { name: 'Report failure', outcome: 'failed', mappingState: 'matched' },
      ]);
      const loaded = page.waitForResponse(response => response.url().includes(`${reportPath}/${endpoint}?`) && response.request().method() === 'GET');
      await page.getByRole('navigation', { name: 'Report views' }).getByRole('button', { name: label, exact: true }).click();
      expect((await loaded).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`view=${view}`));
      // The previous view stays visible during fetch. Wait for this view's tree,
      // not just any group or row left over from the previous selection.
      await expect(page.locator(`[data-report-group^="${view}:"]`).first()).toBeVisible();
      for (let depth = 0; depth < 5; depth++) {
        const closed = page.locator(`[data-report-group^="${view}:"][aria-expanded="false"]`).first();
        if (await closed.count() === 0) break;
        const groupId = await closed.getAttribute('data-report-group');
        await closed.click();
        await expect.poll(() => page.locator('[data-report-group]').evaluateAll(
          (nodes, id) => nodes.find(node => node.getAttribute('data-report-group') === id)?.getAttribute('aria-expanded'),
          groupId,
        )).toBe('true');
      }
      await expect(page.getByRole('button', { name: /^Original checkout/ })).toBeVisible();
      const row = page.getByRole('button', { name: /^Report failure/ });
      await expect(row).toContainText('failed');
      await row.click({ timeout: 10_000 });
      await expect(page).toHaveURL(new RegExp(`scenario=${FAILURE_UUID}`));
      await page.reload();
      await expect(page.getByTestId('report-scenario').getByRole('heading', { name: 'Report failure', exact: true })).toBeVisible();
      await expect(page.getByTestId('report-scenario')).toContainText('Card was declined');
    }
  });

  await test.step('Authorized viewer downloads exact native-report and execution-artifact bytes', async () => {
    const attachmentId = detail!.attachments[0].id;
    for (const url of [
      `${apiURL}${reportPath}/attachments/${attachmentId}`,
      new URL(`/uploads/${artifact!.storedName}`, new URL(apiURL).origin).toString(),
    ]) {
      const response = await request.get(url, { headers: reader.headers });
      expect(response.status()).toBe(200);
      expect(await response.body()).toEqual(expectedBytes);
    }
    const proxy = await page.request.get(`${baseURL}/api/report-attachments/${catalog.project.id}/${run.id}/${attachmentId}`);
    expect(proxy.status()).toBe(200);
    expect(await proxy.body()).toEqual(expectedBytes);
  });

  await test.step('Identical replay retains item/artifact identities, one ingest and the existing generation', async () => {
    const before = await readRun();
    await ingest(mixed, run.currentExecution.id, firstKey);
    const after = await readRun();
    const evidence = (value: Run) => value.items.map(item => ({ id: item.id, status: item.executionStatus, artifacts: item.artifacts }));
    expect(evidence(after)).toEqual(evidence(before));
    const execution = await data<{ ingestHistory: unknown[] }>(await request.get(`${apiURL}/test-runs/${run.id}/executions/${run.currentExecution.id}`, { headers: reader.headers }));
    expect(execution.ingestHistory).toHaveLength(1);
    expect(await overview(1)).toEqual(originalReport!);
  });

  await test.step('A second local build can pass without overwriting the earlier failure and report', async () => {
    const next = await data<Run>(await request.post(`${apiURL}/test-runs/${run.id}/executions`, { headers: member.headers }));
    expect(next.currentExecution.executionIndex).toBe(2);
    seedLocalReportExecution(catalog.project.id, run.id, next.currentExecution.id);
    const ingested = await ingest(recovered, next.currentExecution.id, `J09-${randomUUID()}`);
    expect(ingested.status).toBe('completed');
    expect(ingested.items.map(item => item.executionStatus)).toEqual(['passed', 'passed']);
    expect((await waitForReport(2)).summary).toEqual({ total: 2, passed: 2, failed: 0, skipped: 0, error: 0 });
    expect(await overview(1)).toEqual(originalReport!);
    const original = await readRun();
    expect(original.items.find(item => item.testCaseId === secondCase.id)?.executionStatus).toBe('failed');
    const history = await data<Array<{ executionIndex: number }>>(await request.get(`${apiURL}/test-runs/${run.id}/executions`, { headers: reader.headers }));
    expect(history.map(item => item.executionIndex)).toEqual([2, 1]);
    await page.goto(`${reportPath}?build=1&view=suites&scenario=${FAILURE_UUID}`);
    await expect(page.getByTestId('report-scenario')).toContainText('Card was declined');
    const retained = await request.get(`${apiURL}${reportPath}/attachments/${detail!.attachments[0].id}`, { headers: reader.headers });
    expect(retained.status()).toBe(200);
    expect(await retained.body()).toEqual(expectedBytes);
  });

  await test.step('Outsider cannot read populated reports or download known attachment keys', async () => {
    for (const path of ['', '/scenarios', '/behaviors', '/packages', `/scenarios/${FAILURE_UUID}`]) {
      expect((await request.get(`${apiURL}${reportPath}${path}?build=1`, { headers: outsider.headers })).status()).toBe(403);
    }
    expect((await request.get(`${apiURL}${reportPath}/attachments/${detail!.attachments[0].id}`, { headers: outsider.headers })).status()).toBe(403);
    expect((await request.get(new URL(`/uploads/${artifact!.storedName}`, new URL(apiURL).origin).toString(), { headers: outsider.headers })).status()).toBe(403);
    const context = await browser.newContext();
    try {
      const otherPage = await context.newPage();
      await authenticate(otherPage, request, baseURL!, outsider.sub);
      expect((await otherPage.request.get(`${baseURL}/api/report-attachments/${catalog.project.id}/${run.id}/${detail!.attachments[0].id}`)).status()).toBe(403);
    } finally { await context.close(); }
  });
});
