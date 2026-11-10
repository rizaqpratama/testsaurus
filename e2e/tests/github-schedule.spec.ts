import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect } from '../src/github-fixture';

type Schedule = {
  recurrence: { frequency: string; time: string; timezone: string; weekday?: number; weekdays?: number[] };
  isEnabled: boolean;
  cronExpression: string;
  nextRunAt: string | null;
  lastExecution: { id: string; status: string; error: string | null; result: { skipped?: boolean; reason?: string; executionIndex?: number } | null } | null;
};
type Execution = NonNullable<Schedule['lastExecution']>;

test('J39: scheduled GitHub dispatch: create, pause, run now and delete a run schedule from the browser', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(180_000);
  const { apiURL } = member;
  const { repo, run } = await githubRun({ name: 'J34 scheduled dispatch' });
  const scheduleURL = `${apiURL}/test-runs/${run.id}/github/schedule`;
  const readSchedule = () => request.get(scheduleURL, { headers: member.headers });
  const executions = () => request.get(`${scheduleURL}/executions`, { headers: member.headers }).then(response => data<Execution[]>(response));
  const dispatches = async () => (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/schedule`);
  const panel = page.getByTestId('github-dispatch-schedule-panel');

  await test.step('A run without a schedule reports none, and the API agrees', async () => {
    await expect(panel.getByRole('button', { name: 'Create schedule', exact: true })).toBeVisible();
    await expect(panel.getByText('Last fire')).toHaveCount(0);
    expect((await readSchedule()).status()).toBe(404);
  });

  await test.step('Create a daily schedule from the form and see it persisted', async () => {
    await page.getByRole('button', { name: 'Create schedule', exact: true }).click();
    await expect(panel.getByText('Recurrence')).toBeVisible();
    expect((await readSchedule()).ok()).toBeTruthy();
    const schedule = await data<Schedule>(await readSchedule());
    expect(schedule).toMatchObject({ isEnabled: true, recurrence: { frequency: 'daily', time: '09:00', timezone: 'Asia/Jakarta' } });
    expect(schedule.nextRunAt).not.toBeNull();
    await page.reload();
    await expect(panel).toContainText('Last fire');
    await expect(panel.getByText('Never', { exact: true })).toBeVisible();
    // Nothing is sent to GitHub merely by saving a schedule.
    expect(await dispatches()).toHaveLength(0);
  });

  await test.step('Switch to weekly, change the time and cancel an abandoned edit', async () => {
    await panel.getByRole('button', { name: 'Edit', exact: true }).click();
    await panel.getByLabel('Frequency').selectOption('weekly');
    await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect((await data<Schedule>(await readSchedule())).recurrence.frequency).toBe('daily');
    await panel.getByRole('button', { name: 'Edit', exact: true }).click();
    await panel.getByLabel('Frequency').selectOption('weekly');
    await panel.getByLabel('Day').selectOption('3');
    await panel.getByRole('combobox', { name: 'Hour' }).click();
    await page.getByRole('option', { name: '14', exact: true }).click();
    const saved = page.waitForResponse(res => res.url().endsWith(`/test-runs/${run.id}/github/schedule`) && res.request().method() === 'PATCH');
    await panel.getByRole('button', { name: 'Save changes', exact: true }).click();
    expect((await saved).ok()).toBeTruthy();
    const schedule = await data<Schedule>(await readSchedule());
    expect(schedule.recurrence).toMatchObject({ frequency: 'weekly', weekday: 3, time: '14:00' });
  });

  await test.step('Run now dispatches once and records a completed execution with the new build', async () => {
    await panel.getByRole('button', { name: 'Run now', exact: true }).click();
    await expect.poll(async () => (await executions()).map(entry => entry.status), { timeout: 60_000, intervals: [500, 1000] }).toEqual(['completed']);
    const [execution] = await executions();
    expect(execution.result).toMatchObject({ reason: 'dispatched', executionIndex: 1 });
    const sent = await dispatches();
    expect(sent).toHaveLength(1);
    expect(sent[0].body.inputs).toMatchObject({ testsaurusRunId: String(run.id), testsaurusProjectId: String(catalog.project.id) });
    await page.reload();
    await expect(panel.getByText('Never', { exact: true })).toHaveCount(0);
  });

  await test.step('Run now while that build is still in flight is skipped instead of piling up', async () => {
    await panel.getByRole('button', { name: 'Run now', exact: true }).click();
    const skipped = () => executions().then(list => list.find(entry => entry.result?.skipped));
    await expect.poll(async () => (await skipped())?.result, { timeout: 60_000, intervals: [500, 1000] }).toMatchObject({ skipped: true, reason: 'overlapping_in_flight' });
    expect(await executions()).toHaveLength(2);
    expect(await dispatches()).toHaveLength(1);
  });

  await test.step('Pausing disables Run now and clears the next run; resuming restores it', async () => {
    await panel.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(panel.getByRole('button', { name: 'Resume', exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Run now', exact: true })).toBeDisabled();
    await expect(panel).toContainText('Paused');
    expect((await data<Schedule>(await readSchedule())).isEnabled).toBe(false);
    await panel.getByRole('button', { name: 'Resume', exact: true }).click();
    await expect(panel.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    const schedule = await data<Schedule>(await readSchedule());
    expect(schedule.isEnabled).toBe(true);
    expect(schedule.nextRunAt).not.toBeNull();
  });

  await test.step('Cancelling then confirming deletion removes the schedule but keeps its history reachable', async () => {
    await panel.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.getByTestId('confirm-dialog-cancel').click();
    expect((await readSchedule()).ok()).toBeTruthy();
    await panel.getByRole('button', { name: 'Delete', exact: true }).click();
    const removed = page.waitForResponse(res => res.url().endsWith(`/test-runs/${run.id}/github/schedule`) && res.request().method() === 'DELETE');
    await page.getByTestId('confirm-dialog-confirm').click();
    expect((await removed).ok()).toBeTruthy();
    await expect(panel.getByRole('button', { name: 'Create schedule', exact: true })).toBeVisible();
    await expect(panel.getByText('Last fire')).toHaveCount(0);
    expect((await readSchedule()).status()).toBe(404);
    // Run now has nothing to trigger once the schedule is gone.
    expect((await request.post(`${scheduleURL}/trigger`, { headers: member.headers })).status()).toBe(404);
  });
});

test('J40: a reader may see the schedule but cannot change or trigger it', async ({ request, member, reader, githubRun }) => {
  const { repo, run } = await githubRun({ name: 'J34b schedule permissions' });
  const url = `${member.apiURL}/test-runs/${run.id}/github/schedule`;
  const recurrence = { frequency: 'daily', time: '10:00', timezone: 'Asia/Jakarta' };
  await data(await request.put(url, { headers: member.headers, data: { recurrence, isEnabled: true } }));

  expect((await request.get(url, { headers: reader.headers })).ok()).toBeTruthy();
  for (const denied of [
    await request.put(url, { headers: reader.headers, data: { recurrence: { ...recurrence, time: '11:00' } } }),
    await request.patch(url, { headers: reader.headers, data: { isEnabled: false } }),
    await request.post(`${url}/trigger`, { headers: reader.headers }),
    await request.delete(url, { headers: reader.headers }),
  ]) expect(denied.status()).toBe(403);

  expect((await data<Schedule>(await request.get(url, { headers: member.headers }))).recurrence.time).toBe('10:00');
  expect((await repo.requests()).filter(entry => entry.method === 'POST')).toHaveLength(0);
});
