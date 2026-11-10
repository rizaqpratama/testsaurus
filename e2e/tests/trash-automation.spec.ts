import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect, JOB_ENV } from '../src/github-fixture';

type Removal = { id: number; testCaseId: number; refId: string; kind: string; jobName: string | null; caseState: 'trashed' | 'restored' };
type Configuration = {
  testCaseIds: number[];
  executionLayout: { jobs: Array<{ name: string; assignments: Array<{ testCaseId: number }> }> };
  scopeRemovals: Removal[];
  emptyJobs: Array<{ id: string | null; name: string }>;
};
type Item = { id: number; testCaseId: number | null; sourceDeletedAt: string | null };
type Run = { id: number; currentExecution: { id: number; githubRunId: string | null }; items: Item[] };

const CONTENT = (name: string) => `Scenario: ${name}\n  Given a cart\n  When I pay\n  Then ${name} succeeds`;

test('J37: trashing a case in an automated run drops it from future builds, skips the emptied job and keeps past build history', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(180_000);
  const { apiURL } = member;
  const extra = await data<{ id: number; refId: string; title: string }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Web checkout', content: CONTENT('web checkout') },
  }));
  const api = catalog.testCase.id;
  const { repo, run } = await githubRun({
    testCaseIds: [api, extra.id], name: 'J32 trash scope',
    jobs: [
      { name: 'API job', phase: 'P0', env: JOB_ENV, assignments: [{ testCaseId: api }] },
      { name: 'Web job', phase: 'P0', env: JOB_ENV, assignments: [{ testCaseId: extra.id }] },
    ],
  });
  const readRun = (executionId?: number) => request.get(`${apiURL}/test-runs/${run.id}${executionId ? `?executionId=${executionId}` : ''}`, { headers: member.headers }).then(response => data<Run>(response));
  const readConfiguration = () => request.get(`${apiURL}/test-runs/${run.id}/automation-configuration`, { headers: member.headers }).then(response => data<Configuration>(response));
  const dispatches = async () => (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));

  await authenticate(page, request, baseURL!, member.sub);
  let build1: number;
  await test.step('Build #1 dispatches both jobs while the case is live', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
    await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
    const dispatched = (await readRun()).currentExecution;
    build1 = dispatched.id;
    // Stop the build and let GitHub confirm it, so the next dispatch opens a new build instead of being blocked.
    await page.reload();
    await page.getByTestId('github-stop-btn').click();
    await expect(page.getByTestId('github-stop-btn')).toContainText('Stopping');
    await repo.setRunState(Number(dispatched.githubRunId), { status: 'completed', conclusion: 'cancelled' });
    await expect(page.getByTestId('run-status')).toContainText(/Stopped/, { timeout: 15_000 });
    const [sent] = await dispatches();
    expect(sent.body.inputs.testsaurusJobConfig).toContain('API job');
    expect(sent.body.inputs.testsaurusJobConfig).toContain('Web job');
  });

  await test.step('The typed refId confirmation trashes the case from its page', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-cases/${extra.id}`);
    await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete test case?' });
    await expect(dialog.getByTestId('delete-impact-warning')).toBeVisible();
    // Both the finished build and the next build reference it.
    await expect(dialog.getByTestId('delete-impact-list')).toContainText('J32 trash scope (next build)');
    await expect(dialog.getByTestId('confirm-dialog-confirm')).toBeDisabled();
    await dialog.getByTestId('delete-confirm-input').fill(extra.refId);
    const trashed = page.waitForResponse(res => res.url().endsWith(`/projects/${catalog.project.id}/test-cases/trash`) && res.request().method() === 'POST');
    await dialog.getByTestId('confirm-dialog-confirm').click();
    expect((await trashed).ok()).toBeTruthy();
    await page.waitForURL(`**/projects/${catalog.project.id}/test-cases`);
  });

  await test.step('The case leaves future scope and its job is reported as empty', async () => {
    const configuration = await readConfiguration();
    expect(configuration.testCaseIds).toEqual([api]);
    expect(configuration.executionLayout.jobs.map(job => [job.name, job.assignments.map(a => a.testCaseId)])).toEqual([['API job', [api]], ['Web job', []]]);
    expect(configuration.emptyJobs.map(job => job.name)).toEqual(['Web job']);
    expect(configuration.scopeRemovals.map(removal => [removal.kind, removal.jobName, removal.caseState]).sort()).toEqual([
      ['configured', null, 'trashed'], ['layout_assignment', 'Web job', 'trashed'],
    ]);
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/settings`);
    await expect(page.getByTestId('empty-jobs-alert')).toContainText('Web job will be skipped when dispatching');
    const trashedNote = page.getByTestId('trashed-removals');
    await trashedNote.locator('summary').click();
    await expect(trashedNote).toContainText(extra.refId);
    await expect(page.getByTestId('restored-removals')).toHaveCount(0);
  });

  await test.step('Build #1 keeps the case and its results, flagged as trashed', async () => {
    const past = await readRun(build1);
    const item = past.items.find(entry => entry.testCaseId === extra.id);
    expect(item, 'build #1 still holds the trashed case').toBeDefined();
    expect(item!.sourceDeletedAt).not.toBeNull();
  });

  await test.step('Build #2 dispatches only the job that still has cases', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #2 to GitHub/)).toBeVisible();
    const sent = await dispatches();
    expect(sent).toHaveLength(2);
    expect(sent[1].body.inputs.testsaurusJobConfig).toContain('API job');
    expect(sent[1].body.inputs.testsaurusJobConfig).not.toContain('Web job');
    const current = (await readRun()).currentExecution.id;
    expect((await readRun(current)).items.map(entry => entry.testCaseId)).toEqual([api]);
    // Past build is frozen: still two items in #1.
    expect((await readRun(build1)).items.map(entry => entry.testCaseId).sort()).toEqual([api, extra.id].sort());
  });
});

test('J38: restoring a trashed case never re-adds it; the removed scope is reviewed from the Trash dialog or the run settings', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const createCase = (title: string) => request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers, data: { title, content: CONTENT(title) } }).then(response => data<{ id: number; refId: string; title: string }>(response));
  const first = await createCase('Restore via dialog');
  const second = await createCase('Restore via banner');
  const base = catalog.testCase.id;
  const { run } = await githubRun({
    testCaseIds: [base, first.id, second.id], name: 'J33 restore scope',
    jobs: [
      { name: 'Base job', phase: 'P0', env: JOB_ENV, assignments: [{ testCaseId: base }] },
      { name: 'Restored job', phase: 'P0', env: JOB_ENV, assignments: [{ testCaseId: first.id }, { testCaseId: second.id }] },
    ],
  });
  const readConfiguration = () => request.get(`${apiURL}/test-runs/${run.id}/automation-configuration`, { headers: member.headers }).then(response => data<Configuration>(response));
  // Every case here is in a run, so the server wants the refId (one case) or the count (several).
  const refs = new Map([[first.id, first.refId], [second.id, second.refId]]);
  const trashIds = async (ids: number[]) => {
    const response = await request.post(`${apiURL}/projects/${catalog.project.id}/test-cases/trash`, {
      headers: member.headers, data: { ids, confirm: ids.length === 1 ? refs.get(ids[0]) : String(ids.length) },
    });
    expect(response.ok(), `${response.status()} trash`).toBeTruthy();
  };
  await trashIds([first.id, second.id]);
  expect((await readConfiguration()).testCaseIds).toEqual([base]);

  await authenticate(page, request, baseURL!, member.sub);
  await test.step('Trash lists both cases and a restore alone leaves the run untouched', async () => {
    await page.goto(`/projects/${catalog.project.id}/trash`);
    await expect(page.getByTestId('trash-row')).toHaveCount(2);
    await page.getByLabel(`Select ${first.refId}`).check();
    await page.getByLabel(`Select ${second.refId}`).check();
    const restored = page.waitForResponse(res => res.url().endsWith(`/projects/${catalog.project.id}/test-cases/trash/restore`) && res.request().method() === 'POST');
    await page.getByTestId('trash-restore').click();
    expect((await restored).ok()).toBeTruthy();
    await expect(page.getByTestId('restore-scope-list')).toContainText(first.title);
    await expect(page.getByTestId('restore-scope-list')).toContainText(second.title);
    await expect(page.getByTestId('restore-scope-list')).toContainText('job Restored job');
    expect((await readConfiguration()).testCaseIds).toEqual([base]);
  });

  await test.step('Adding back only the first case re-adds its scope and dismisses the rest', async () => {
    const dialog = page.getByRole('dialog', { name: 'Add restored test cases back to test runs?' });
    // A case has one removal per place it was in (next build, job), so clear them all.
    for (const checkbox of await dialog.getByRole('checkbox', { name: new RegExp(second.title) }).all()) await checkbox.uncheck();
    const resolved = page.waitForResponse(res => res.url().endsWith(`/projects/${catalog.project.id}/test-cases/trash/resolve-scope`) && res.request().method() === 'POST');
    await dialog.getByTestId('restore-scope-apply').click();
    expect((await resolved).ok()).toBeTruthy();
    await expect(dialog).not.toBeVisible();
    const configuration = await readConfiguration();
    expect(configuration.testCaseIds.sort()).toEqual([base, first.id].sort());
    const restoredJob = configuration.executionLayout.jobs.find(job => job.name === 'Restored job')!;
    expect(restoredJob.assignments.map(a => a.testCaseId)).toEqual([first.id]);
    expect(configuration.scopeRemovals).toEqual([]);
    expect(configuration.emptyJobs).toEqual([]);
  });

  await test.step('Trashing again offers a fresh review from the run settings banner', async () => {
    await trashIds([first.id]);
    await request.post(`${apiURL}/projects/${catalog.project.id}/test-cases/trash/restore`, { headers: member.headers, data: { ids: [first.id] } });
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/settings`);
    const banner = page.getByTestId('restored-removals');
    await expect(banner).toContainText(first.refId);
    await banner.getByRole('button', { name: 'Add back', exact: true }).click();
    await expect(page.getByTestId('restored-removals')).toHaveCount(0);
    expect((await readConfiguration()).testCaseIds.sort()).toEqual([base, first.id].sort());
  });

  await test.step('Dismissing leaves a restored case out and stops asking', async () => {
    await trashIds([first.id]);
    await request.post(`${apiURL}/projects/${catalog.project.id}/test-cases/trash/restore`, { headers: member.headers, data: { ids: [first.id] } });
    await page.reload();
    const banner = page.getByTestId('restored-removals');
    await expect(banner).toContainText(first.refId);
    await banner.getByRole('button', { name: 'Dismiss', exact: true }).click();
    await expect(page.getByTestId('restored-removals')).toHaveCount(0);
    await expect.poll(async () => (await readConfiguration()).scopeRemovals).toEqual([]);
    const configuration = await readConfiguration();
    expect(configuration.testCaseIds).not.toContain(first.id);
    expect(configuration.scopeRemovals).toEqual([]);
  });
});
