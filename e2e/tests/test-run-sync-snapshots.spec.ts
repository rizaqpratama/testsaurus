import { data, test, expect } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Item = { id: number; testCaseId: number; executionStatus: string; notes: string | null; snapshotTitle: string; snapshotSteps: { rawContent?: string } | null };
type Run = { id: number; items: Item[] };

const content = (step: string) => `Scenario: sync check\n  Given a cart\n  When ${step}\n  Then checkout succeeds`;

test('J49: Sync Not Executed Only refreshes untouched cases and keeps results; Sync All refreshes everything and resets results', async ({ page, request, baseURL, catalog, member }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const executed = catalog.testCase;
  const untouched = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title: 'Untouched original', content: content('I pay by card') },
  }));
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers, data: { name: 'J49 sync snapshots', executionMode: 'manual', testCaseIds: [executed.id, untouched.id] },
  }));
  const itemOf = (value: Run, testCaseId: number) => value.items.find(item => item.testCaseId === testCaseId)!;
  const readRun = () => request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }).then(response => data<Run>(response));
  const edit = async (id: number, title: string, step: string) => data(await request.patch(`${apiURL}/test-cases/${id}`, { headers: member.headers, data: { title, content: content(step) } }));

  // One case already has a result and a note; the other has not been touched.
  await data(await request.patch(`${apiURL}/runs/${run.id}/items/${itemOf(run, executed.id).id}`, { headers: member.headers, data: { executionStatus: 'passed', notes: 'Verified before the edit' } }));
  const originalExecutedTitle = executed.title;
  await edit(executed.id, 'Executed edited', 'I pay by wallet');
  await edit(untouched.id, 'Untouched edited', 'I pay by wallet');

  await test.step('Until a sync, the run still shows the cases as they were when it was created', async () => {
    const before = await readRun();
    expect(itemOf(before, executed.id)).toMatchObject({ snapshotTitle: originalExecutedTitle, executionStatus: 'passed' });
    expect(itemOf(before, untouched.id).snapshotTitle).toBe('Untouched original');
  });

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);

  await test.step('Cancelling the confirmation changes nothing', async () => {
    await page.getByRole('button', { name: 'Sync Not Executed Only', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sync Test Snapshots' })).toBeVisible();
    await page.getByTestId('confirm-dialog-cancel').click();
    expect(itemOf(await readRun(), untouched.id).snapshotTitle).toBe('Untouched original');
  });

  await test.step('Sync Not Executed Only refreshes the untouched case and leaves the executed one alone', async () => {
    await page.getByRole('button', { name: 'Sync Not Executed Only', exact: true }).click();
    await page.getByTestId('confirm-dialog-confirm').click();
    await expect(page.getByText('Not executed snapshots synced.')).toBeVisible();
    const after = await readRun();
    expect(itemOf(after, untouched.id)).toMatchObject({ snapshotTitle: 'Untouched edited', executionStatus: 'not_executed' });
    expect(itemOf(after, untouched.id).snapshotSteps?.rawContent).toContain('I pay by wallet');
    expect(itemOf(after, executed.id)).toMatchObject({ snapshotTitle: originalExecutedTitle, executionStatus: 'passed', notes: 'Verified before the edit' });
    await page.reload();
    await expect(page.getByRole('main').getByText('Untouched edited', { exact: true }).first()).toBeVisible();
  });

  await test.step('Sync All refreshes every case and resets the recorded result and notes', async () => {
    await page.getByRole('button', { name: 'Sync All', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Sync Test Snapshots' })).toContainText('reset execution results');
    await page.getByTestId('confirm-dialog-confirm').click();
    await expect(page.getByText('All test snapshots synced and execution reset.')).toBeVisible();
    const after = await readRun();
    expect(itemOf(after, executed.id)).toMatchObject({ snapshotTitle: 'Executed edited', executionStatus: 'not_executed', notes: null });
    expect(itemOf(after, executed.id).snapshotSteps?.rawContent).toContain('I pay by wallet');
    expect(itemOf(after, untouched.id).snapshotTitle).toBe('Untouched edited');
    await page.reload();
    await expect(page.getByRole('main').getByText('Executed edited', { exact: true }).first()).toBeVisible();
  });
});
