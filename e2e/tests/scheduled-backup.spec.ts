import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Schedule = { id: string; name: string; jobType: string; isEnabled: boolean; executionCount: number };
type Execution = { id: string; scheduleId: string; status: string; result: Record<string, unknown> | null };
type Backup = { id: number; projectId: number; storageKey: string };

test('J24: configure and trigger backup schedules through UI, preserve history and stop work after owner deletion', async ({ page, request, baseURL, admin }) => {
  const { apiURL, headers } = admin;
  const project = await data<{ id: number; name: string }>(await request.post(`${apiURL}/projects`, { headers, data: { name: `E2E schedule owner ${Date.now()}` } }));
  const schedulesURL = `${apiURL}/projects/${project.id}/schedules`;
  let ownerDeleted = false;
  await authenticate(page, request, baseURL!);
  const createInUI = async (name: string): Promise<Schedule> => {
    await page.getByRole('button', { name: 'Add Schedule', exact: true }).click();
    await page.getByPlaceholder('e.g. Daily Backup', { exact: true }).fill(name);
    await page.getByPlaceholder('0 2 * * *', { exact: true }).fill('0 0 1 1 *');
    await page.getByLabel('Enabled', { exact: true }).uncheck();
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${project.id}/schedules`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save Schedule', exact: true }).click();
    const schedule = await data<Schedule>(await created);
    expect(schedule.isEnabled).toBe(false);
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    return schedule;
  };
  try {
    let schedule: Schedule;
    await test.step('Create a disabled schedule, edit its name and reload through UI', async () => {
      await page.goto(`/projects/${project.id}/settings/backup`);
      schedule = await createInUI('QA deterministic project backup');
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByPlaceholder('e.g. Daily Backup', { exact: true }).fill('QA reviewed backup schedule');
      const edited = page.waitForResponse(response => response.url().endsWith(`/schedules/${schedule.id}`) && response.request().method() === 'PATCH');
      await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
      expect((await edited).ok()).toBeTruthy();
      await page.reload();
      await expect(page.getByText('QA reviewed backup schedule', { exact: true })).toBeVisible();
      await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
    });
    await test.step('Manually trigger twice through UI and verify backup and execution history', async () => {
      for (let index = 0; index < 2; index++) {
        const triggered = page.waitForResponse(response => response.url().endsWith(`/schedules/${schedule.id}/trigger`) && response.request().method() === 'POST');
        await page.getByRole('button', { name: 'Run Now', exact: true }).click();
        expect(await data<Execution>(await triggered)).toMatchObject({ scheduleId: schedule.id, status: 'completed' });
        await expect(page.getByText(`Runs: ${index + 1}`, { exact: true })).toBeVisible();
      }
      expect(await data<Execution[]>(await request.get(`${schedulesURL}/${schedule.id}/executions`, { headers }))).toHaveLength(2);
      expect(await data<Backup[]>(await request.get(`${apiURL}/projects/${project.id}/backups`, { headers }))).toHaveLength(2);
    });
    await test.step('Cancel schedule deletion, then confirm it through UI and preserve existing backups', async () => {
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByTestId('confirm-dialog-cancel').click();
      expect(await data<Schedule[]>(await request.get(schedulesURL, { headers }))).toHaveLength(1);
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      const deleted = page.waitForResponse(response => response.url().endsWith(`/schedules/${schedule.id}`) && response.request().method() === 'DELETE');
      await page.getByTestId('confirm-dialog-confirm').click();
      expect((await deleted).ok()).toBeTruthy();
      await expect(page.getByText('QA reviewed backup schedule', { exact: true })).toHaveCount(0);
      expect((await request.post(`${schedulesURL}/${schedule.id}/trigger`, { headers })).status()).toBe(404);
      expect(await data<Backup[]>(await request.get(`${apiURL}/projects/${project.id}/backups`, { headers }))).toHaveLength(2);
    });
    await test.step('Delete the owning project through UI; its former schedule cannot create future backups', async () => {
      const owned = await createInUI('QA deleted owner schedule');
      await page.goto(`/projects/${project.id}/settings/general`);
      await page.getByLabel('Type project name to confirm', { exact: true }).fill(project.name);
      await page.getByRole('button', { name: 'Delete Project', exact: true }).click();
      const deleted = page.waitForResponse(response => response.url().endsWith(`/projects/${project.id}`) && response.request().method() === 'DELETE');
      await page.getByTestId('confirm-dialog-confirm').click();
      expect((await deleted).ok()).toBeTruthy();
      ownerDeleted = true;
      const trigger = await request.post(`${apiURL}/schedules/${owned.id}/trigger`, { headers });
      // A retained orphan schedule may record a failed owner lookup; it must never succeed.
      if (trigger.ok()) expect(await data<Execution>(trigger)).toMatchObject({ status: 'failed' });
      else expect([400, 404]).toContain(trigger.status());
      expect((await request.get(`${apiURL}/projects/${project.id}`, { headers })).status()).toBe(404);
      const schedules = await data<Schedule[]>(await request.get(`${apiURL}/schedules`, { headers }));
      if (schedules.some(item => item.id === owned.id)) expect((await request.delete(`${apiURL}/schedules/${owned.id}`, { headers })).ok()).toBeTruthy();
    });
  } finally {
    if (!ownerDeleted) expect((await request.delete(`${apiURL}/projects/${project.id}`, { headers })).ok()).toBeTruthy();
  }
});

test('J24: project-scoped actor cannot operate on a foreign schedule ID', async ({ request, catalog, otherCatalog, admin, createKey }) => {
  const key = await createKey(admin, [catalog.project.id], ['MANAGE_PROJECT_BACKUPS']);
  const foreignURL = `${admin.apiURL}/projects/${otherCatalog.project.id}`;
  const foreign = await data<Schedule>(await request.post(`${foreignURL}/schedules`, {
    headers: admin.headers, data: { name: 'Foreign backup schedule', jobType: 'project-backup', payload: { projectId: otherCatalog.project.id }, cronExpression: '*/5 * * * *', isEnabled: false },
  }));
  const disguisedURL = `${admin.apiURL}/projects/${catalog.project.id}/schedules/${foreign.id}`;
  await test.step('A project schedule cannot target another project through its payload', async () => {
    expect((await request.post(`${admin.apiURL}/projects/${catalog.project.id}/schedules`, {
      headers: key.headers, data: { name: 'Forged backup target', jobType: 'project-backup', payload: { projectId: otherCatalog.project.id }, cronExpression: '*/5 * * * *', isEnabled: false },
    })).status()).toBe(400);
  });
  const backupsBefore = await data<Backup[]>(await request.get(`${foreignURL}/backups`, { headers: admin.headers }));
  await test.step('Foreign trigger, update, delete and execution history are refused', async () => {
    expect((await request.post(`${disguisedURL}/trigger`, { headers: key.headers })).status()).toBe(404);
    expect((await request.patch(disguisedURL, { headers: key.headers, data: { name: 'Unauthorized rename' } })).status()).toBe(404);
    expect((await request.get(`${disguisedURL}/executions`, { headers: key.headers })).status()).toBe(404);
    expect((await request.delete(disguisedURL, { headers: key.headers })).status()).toBe(404);
  });
  await test.step('Foreign project schedule, history and backups remain unchanged', async () => {
    expect(await data<Schedule[]>(await request.get(`${foreignURL}/schedules`, { headers: admin.headers }))).toEqual(expect.arrayContaining([expect.objectContaining({ id: foreign.id, name: foreign.name })]));
    expect(await data<Execution[]>(await request.get(`${foreignURL}/schedules/${foreign.id}/executions`, { headers: admin.headers }))).toEqual([]);
    expect(await data<Backup[]>(await request.get(`${foreignURL}/backups`, { headers: admin.headers }))).toEqual(backupsBefore);
  });
});
