import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect } from '../src/github-fixture';

type Execution = { id: number; githubRunId: string | null; lastAcceptedGithubRunAttempt: number | null };
type Run = { currentExecution: Execution; items: Array<{ testCaseId: number; executionStatus: string }> };

const COMMIT_SHA = 'b'.repeat(40);

test('J46: ingest rejects duplicate, conflicting, stale and foreign GitHub callbacks without touching recorded results', async ({ page, request, baseURL, catalog, member, createKey, githubRun }) => {
  test.setTimeout(180_000);
  const { apiURL } = member;
  const failing = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Report failure', content: 'Scenario: declined payment\n  Given a cart\n  When I pay\n  Then the card is declined' },
  }));
  const ids = [catalog.testCase.id, failing.id];
  const mixed = await readFile(new URL('../fixtures/reports/v1/mixed.zip', import.meta.url));
  const recovered = await readFile(new URL('../fixtures/reports/v1/recovered.zip', import.meta.url));
  const digest = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
  const { run } = await githubRun({ testCaseIds: ids, name: 'J46 ingest edges' });
  const key = await createKey(member, [catalog.project.id], ['EXECUTE_TEST_RUNS']);
  const readRun = () => request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }).then(response => data<Run>(response));
  const verdicts = (value: Run) => Object.fromEntries(value.items.map(item => [item.testCaseId, item.executionStatus]));

  type Send = { buffer: Buffer; attempt?: number; idempotencyKey?: string | null; githubRunId?: string; };
  const send = (execution: Execution, githubRunId: string, options: Send) => request.post(`${apiURL}/runs/ingest?runId=${run.id}`, {
    headers: { ...key.headers, ...(options.idempotencyKey === null ? {} : { 'x-idempotency-key': options.idempotencyKey ?? `J46-${randomUUID()}` }) },
    multipart: {
      runId: String(run.id), executionId: String(execution.id), githubRunId: options.githubRunId ?? githubRunId,
      ...(options.attempt == null ? {} : { githubRunAttempt: String(options.attempt) }),
      sourceDigest: digest(options.buffer),
      commitSha: COMMIT_SHA,
      file: { name: 'reports.zip', mimeType: 'application/zip', buffer: options.buffer },
    },
  });
  const body = async (response: Awaited<ReturnType<typeof send>>) => JSON.stringify(await response.json());

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
  await page.getByTestId('github-dispatch-btn').click();
  await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
  await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
  const execution = (await readRun()).currentExecution;
  const githubRunId = execution.githubRunId!;

  await test.step('A callback without an idempotency key is refused', async () => {
    const response = await send(execution, githubRunId, { buffer: mixed, attempt: 1, idempotencyKey: null });
    expect(response.status()).toBe(400);
    expect(await body(response)).toContain('Idempotency key is required');
    expect(verdicts(await readRun())).not.toHaveProperty(String(ids[0]), 'passed');
  });

  let accepted: Record<string, string>;
  await test.step('Attempt 1 is applied once and an exact replay changes nothing', async () => {
    const key1 = `J46-${randomUUID()}`;
    expect((await send(execution, githubRunId, { buffer: mixed, attempt: 1, idempotencyKey: key1 })).ok()).toBeTruthy();
    accepted = verdicts(await readRun());
    expect(accepted).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'failed' });
    expect((await send(execution, githubRunId, { buffer: mixed, attempt: 1, idempotencyKey: key1 })).ok()).toBeTruthy();
    expect(verdicts(await readRun())).toEqual(accepted);
  });

  await test.step('The same attempt with a different report is a conflict, not an overwrite', async () => {
    const response = await send(execution, githubRunId, { buffer: recovered, attempt: 1 });
    expect(response.status()).toBe(409);
    expect(await body(response)).toContain('already accepted with a different report digest');
    expect(verdicts(await readRun())).toEqual(accepted);
  });

  await test.step('A callback from a different GitHub run cannot claim this build', async () => {
    const response = await send(execution, githubRunId, { buffer: recovered, attempt: 2, githubRunId: String(Number(githubRunId) + 777) });
    expect(response.status()).toBe(400);
    expect(await body(response)).toContain('GitHub run id does not match the routed execution');
    expect(verdicts(await readRun())).toEqual(accepted);
  });

  await test.step('A corrupt report archive is refused and nothing is recorded', async () => {
    const response = await send(execution, githubRunId, { buffer: Buffer.from('PK not really a report archive'), attempt: 2 });
    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
    expect(verdicts(await readRun())).toEqual(accepted);
    expect((await readRun()).currentExecution.lastAcceptedGithubRunAttempt).toBe(1);
  });

  await test.step('Attempt 3 lands first, so a late attempt 2 is stale and ignored', async () => {
    expect((await send(execution, githubRunId, { buffer: recovered, attempt: 3 })).ok()).toBeTruthy();
    const afterThree = await readRun();
    expect(afterThree.currentExecution.lastAcceptedGithubRunAttempt).toBe(3);
    expect(verdicts(afterThree)).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'passed' });
    const late = await send(execution, githubRunId, { buffer: mixed, attempt: 2 });
    expect(late.status()).toBe(409);
    expect(await body(late)).toContain('Stale GitHub run attempt callback');
    const afterLate = await readRun();
    expect(verdicts(afterLate)).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'passed' });
    expect(afterLate.currentExecution.lastAcceptedGithubRunAttempt).toBe(3);
  });

  await test.step('The by-tc-ref-id update only accepts REF#INDEX row references', async () => {
    const url = `${apiURL}/test-runs/${run.id}/executions/${execution.id}/items/by-tc-ref-id`;
    const malformed = await request.patch(url, { headers: key.headers, data: { tcRefId: 'NO-INDEX', executionStatus: 'passed' } });
    expect(malformed.status()).toBe(400);
    expect(await body(malformed)).toContain('tcRefId must use REF#IDX');
    const unknown = await request.patch(url, { headers: key.headers, data: { tcRefId: 'NOPE-1#1', executionStatus: 'failed' } });
    expect(unknown.status()).toBeGreaterThanOrEqual(400);
    expect(unknown.status()).toBeLessThan(500);
    expect(verdicts(await readRun())).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'passed' });
  });
});
