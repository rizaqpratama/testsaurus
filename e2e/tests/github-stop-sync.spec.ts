import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { prepareDispatchableRun, registerFakeGithubRepo, type FakeGithubRepo } from '../src/github-fixture';

type Execution = { id: number; executionIndex: number; status: string; githubRunId: string | null };
type Run = { id: number; status: string; currentExecution: Execution; items: Array<{ id: number; executionStatus: string }> };

let repo: FakeGithubRepo | undefined;
test.afterEach(async () => { await repo?.remove(); repo = undefined; });

test('J21: stop requests one cancellation, holds the build slot until GitHub confirms, then frees it without touching evidence', async ({ page, request, baseURL, catalog, admin, member }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  repo = await registerFakeGithubRepo(request);
  const { run } = await prepareDispatchableRun(request, { admin, dispatcher: member, projectId: catalog.project.id, repo, testCaseIds: [catalog.testCase.id], name: 'J21 stop and sync' });
  const readRun = () => request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }).then(response => data<Run>(response));
  const posts = async (suffix: string) => (await repo!.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith(suffix));

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);

  let githubRunId: string;
  await test.step('Dispatch links the build to its workflow run and enables stop without sending any cancellation', async () => {
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByTestId('github-stop-btn')).toBeVisible();
    await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
    githubRunId = (await readRun()).currentExecution.githubRunId!;
    await page.reload();
    await expect(page.getByTestId('github-stop-btn')).toBeEnabled();
    expect(await posts('/cancel')).toHaveLength(0);
  });

  await test.step('Confirmed stop sends one cancellation to the linked run and reserves the slot', async () => {
    await page.getByTestId('github-stop-btn').click();
    await expect(page.getByText(/Stop requested\. This build stays reserved until GitHub confirms it has stopped\./)).toBeVisible();
    await expect(page.getByTestId('github-stop-btn')).toContainText('Stopping');
    await expect(page.getByTestId('github-stop-btn')).toBeDisabled();
    const cancels = await posts('/cancel');
    expect(cancels).toHaveLength(1);
    expect(cancels[0].path).toContain(`/actions/runs/${githubRunId}/cancel`);
    expect((await readRun()).currentExecution.status).toBe('stopping');

    // Repeating the stop is an observation, not a second cancellation.
    expect((await request.post(`${apiURL}/test-runs/${run.id}/github/stop`, { headers: member.headers })).ok()).toBeTruthy();
    expect(await posts('/cancel')).toHaveLength(1);
    // The reserved slot blocks a second dispatch and nothing reaches the provider.
    const blocked = await request.post(`${apiURL}/test-runs/${run.id}/github/dispatch`, { headers: member.headers });
    expect(blocked.status()).toBe(409);
    expect(await posts('/dispatches')).toHaveLength(1);
    expect((await readRun()).currentExecution.status).toBe('stopping');
    await expect(page.getByTestId('github-dispatch-btn')).toHaveCount(0);
  });

  await test.step('Provider confirmation cancels the build, frees the slot and survives reload', async () => {
    await repo!.setRunState(Number(githubRunId), { status: 'completed', conclusion: 'cancelled' });
    // While stopping the page polls GitHub state every few seconds.
    await expect(page.getByTestId('run-status')).toContainText(/Stopped/, { timeout: 15_000 });
    await expect(page.getByTestId('github-dispatch-btn')).toBeVisible();
    expect((await readRun()).currentExecution.status).toBe('cancelled');
    await page.reload();
    await expect(page.getByTestId('run-status')).toContainText(/Stopped/);
    // State synchronisation never deletes execution evidence.
    const after = await readRun();
    expect(after.items.map(item => item.executionStatus)).toEqual(['not_executed']);
    expect(await posts('/cancel')).toHaveLength(1);
  });

  await test.step('A new dispatch is accepted after the slot is released', async () => {
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #2 to GitHub/)).toBeVisible();
    expect(await posts('/dispatches')).toHaveLength(2);
  });
});
