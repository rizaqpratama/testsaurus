import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { prepareDispatchableRun, registerFakeGithubRepo, type FakeGithubRepo } from '../src/github-fixture';

type Artifact = { id: number; storedName: string };
type Item = { id: number; testCaseId: number; executionStatus: string; artifacts: Artifact[] };
type Execution = { id: number; executionIndex: number; status: string; githubRunId: string | null; commit: string | null; branch: string | null; jobPlanKey: string | null; lastAcceptedGithubRunAttempt: number | null };
type Run = { id: number; status: string; currentExecution: Execution; items: Item[] };

const COMMIT_SHA = 'a'.repeat(40);
let repo: FakeGithubRepo | undefined;
test.afterEach(async () => { await repo?.remove(); repo = undefined; });

test('J21: dispatch reaches GitHub, results ingest, failed-only rerun keeps passing evidence and a fresh build keeps history', async ({ page, request, baseURL, catalog, admin, member, createKey }) => {
  test.setTimeout(180_000);
  const { apiURL } = member;
  const failing = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Report failure', content: 'Scenario: declined payment\n  Given a cart\n  When I pay\n  Then the card is declined' },
  }));
  const ids = [catalog.testCase.id, failing.id];
  const mixed = await readFile(new URL('../fixtures/reports/v1/mixed.zip', import.meta.url));
  const recovered = await readFile(new URL('../fixtures/reports/v1/recovered.zip', import.meta.url));
  const digest = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');
  repo = await registerFakeGithubRepo(request);
  const { run } = await prepareDispatchableRun(request, { admin, dispatcher: member, projectId: catalog.project.id, repo, testCaseIds: ids, name: 'J21 dispatch lifecycle' });
  const key = await createKey(member, [catalog.project.id], ['EXECUTE_TEST_RUNS']);
  const readRun = (executionId?: number) => request.get(`${apiURL}/test-runs/${run.id}${executionId ? `?executionId=${executionId}` : ''}`, { headers: member.headers }).then(response => data<Run>(response));
  const callback = async (buffer: Buffer, execution: Execution, githubRunId: string, githubRunAttempt: number) => data<Run>(await request.post(`${apiURL}/runs/ingest?runId=${run.id}`, {
    headers: { ...key.headers, 'x-idempotency-key': `J21-${randomUUID()}` },
    multipart: {
      runId: String(run.id), executionId: String(execution.id), githubRunId, githubRunAttempt: String(githubRunAttempt), sourceDigest: digest(buffer), commitSha: COMMIT_SHA,
      file: { name: 'reports.zip', mimeType: 'application/zip', buffer },
    },
  }));
  const evidence = (value: Run, testCaseId: number) => value.items.filter(item => item.testCaseId === testCaseId).map(item => ({ id: item.id, status: item.executionStatus, artifacts: item.artifacts }));

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);

  let first: Execution;
  let githubRunId: string;
  await test.step('Dispatch sends the exact ref, plan and IDs and correlates the right run despite an unrelated candidate', async () => {
    // A same-branch run from someone else must never be linked to this execution.
    await repo!.addUnrelatedRun('Someone else\'s manual run');
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
    await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
    const dispatched = await readRun();
    first = dispatched.currentExecution;
    githubRunId = first.githubRunId!;
    // The first dispatch fills the pristine initial execution rather than stranding it.
    expect(first).toMatchObject({ executionIndex: 1, branch: 'main', jobPlanKey: 'fixture-plan' });
    // Dispatch pins no revision; the runner reports the commit it executed in its callback.
    expect(first.commit).toBeNull();

    const sent = (await repo!.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));
    expect(sent).toHaveLength(1);
    expect(sent[0].body.ref).toBe('main');
    expect(sent[0].body.inputs).toMatchObject({
      testsaurusRunId: String(run.id), testsaurusProjectId: String(catalog.project.id),
      testsaurusExecutionId: String(first.id), testsaurusJobConfigKey: 'fixture-plan',
    });
    expect(sent[0].body.inputs.testsaurusJobConfig).toContain('Fixture job');
    const mine = (await repo!.runs()).find(candidate => candidate.inputs.testsaurusExecutionId === String(first.id))!;
    expect(String(mine.id)).toBe(githubRunId);
  });

  await test.step('The runner callback uses the real ingestion API and renders mixed outcomes', async () => {
    await repo!.setRunState(Number(githubRunId), { status: 'completed', conclusion: 'failure' });
    const ingested = await callback(mixed, first, githubRunId, 1);
    expect(Object.fromEntries(ingested.items.map(item => [item.testCaseId, item.executionStatus]))).toEqual({ [ids[0]]: 'passed', [ids[1]]: 'failed' });
    expect(ingested.currentExecution.commit).toBe(COMMIT_SHA);
    await page.reload();
    await expect(page.getByTestId('run-status')).toContainText(/failed/i);
    await expect(page.getByTestId('github-rerun-btn')).toContainText('Re-run failed tests (1)');
  });

  let passedBefore: ReturnType<typeof evidence>;
  await test.step('Failed-jobs rerun calls only the native endpoint for the same GitHub run and execution', async () => {
    passedBefore = evidence(await readRun(), ids[0]);
    await page.getByTestId('github-rerun-btn').click();
    await page.getByTestId('confirm-dialog-confirm').click();
    await expect(page.getByText(/Re-running Execution #1 on GitHub/)).toBeVisible();
    const calls = (await repo!.requests()).filter(entry => entry.method === 'POST');
    expect(calls.filter(entry => entry.path.endsWith('/rerun-failed-jobs'))).toHaveLength(1);
    expect(calls.find(entry => entry.path.endsWith('/rerun-failed-jobs'))!.path).toContain(`/actions/runs/${githubRunId}/`);
    // A native rerun is not a new Testsaurus build and dispatches nothing.
    expect(calls.filter(entry => entry.path.endsWith('/dispatches'))).toHaveLength(1);
    expect((await readRun()).currentExecution.id).toBe(first.id);
    expect((await repo!.runs()).find(candidate => String(candidate.id) === githubRunId)!.run_attempt).toBe(2);
  });

  await test.step('Attempt 2 results update failed evidence and leave passing evidence untouched', async () => {
    await repo!.setRunState(Number(githubRunId), { status: 'completed', conclusion: 'success' });
    const after = await callback(recovered, first, githubRunId, 2);
    expect(evidence(after, ids[0])).toEqual(passedBefore);
    expect(after.items.find(item => item.testCaseId === ids[1])!.executionStatus).toBe('passed');
    expect(after.currentExecution.id).toBe(first.id);
    expect(after.currentExecution.lastAcceptedGithubRunAttempt).toBe(2);
  });

  await test.step('A fresh dispatch opens Build #2 and preserves the first build as frozen history', async () => {
    await page.reload();
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #2 to GitHub/)).toBeVisible();
    await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
    const second = (await readRun()).currentExecution;
    expect(second).toMatchObject({ executionIndex: 2 });
    expect(second.githubRunId).not.toBe(githubRunId);
    const history = await data<Array<{ id: number; executionIndex: number }>>(await request.get(`${apiURL}/test-runs/${run.id}/executions`, { headers: member.headers }));
    expect(history.map(entry => entry.executionIndex)).toEqual([2, 1]);
    const original = await readRun(first.id);
    expect(original.currentExecution).toMatchObject({ id: first.id, githubRunId, jobPlanKey: 'fixture-plan' });
    expect(evidence(original, ids[0])).toEqual(passedBefore);
  });
});
