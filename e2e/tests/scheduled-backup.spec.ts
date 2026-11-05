import { test, expect, data } from '../src/catalog-fixture';

type Schedule = { id: string; name: string; jobType: string; isEnabled: boolean; executionCount: number };
type Execution = { id: string; scheduleId: string; status: string; result: Record<string, unknown> | null };
type Backup = { id: number; projectId: number; storageKey: string };

test('J24: a project schedule triggers deterministic backup executions, records history, and stops after deletion', async ({ request, catalog, admin }) => {
  const { apiURL, headers } = admin;
  const projectURL = `${apiURL}/projects/${catalog.project.id}`;
  const schedulesURL = `${projectURL}/schedules`;
  const backupURL = `${projectURL}/backups`;
  const initialBackups = await data<Backup[]>(await request.get(backupURL, { headers }));
  const schedule = await data<Schedule>(await request.post(schedulesURL, {
    headers,
    data: {
      name: 'E2E deterministic project backup', jobType: 'project-backup',
      payload: { projectId: catalog.project.id }, cronExpression: '*/5 * * * *',
      timezone: 'UTC', isEnabled: false,
    },
  }));

  await test.step('Disabled schedule is listed for its project without waiting for cron', async () => {
    expect(schedule).toMatchObject({ jobType: 'project-backup', isEnabled: false });
    expect(await data<Schedule[]>(await request.get(schedulesURL, { headers }))).toEqual(expect.arrayContaining([expect.objectContaining({ id: schedule.id })]));
  });

  await test.step('Manual triggers complete and create project backup history', async () => {
    const first = await data<Execution>(await request.post(`${schedulesURL}/${schedule.id}/trigger`, { headers }));
    const second = await data<Execution>(await request.post(`${schedulesURL}/${schedule.id}/trigger`, { headers }));
    expect(first).toMatchObject({ scheduleId: schedule.id, status: 'completed' });
    expect(second).toMatchObject({ scheduleId: schedule.id, status: 'completed' });
    const history = await data<Execution[]>(await request.get(`${schedulesURL}/${schedule.id}/executions`, { headers }));
    expect(history.map(run => run.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(history).toHaveLength(2);
    const backups = await data<Backup[]>(await request.get(backupURL, { headers }));
    expect(backups).toHaveLength(initialBackups.length + 2);
    expect(backups.every(backup => backup.projectId === catalog.project.id)).toBeTruthy();
  });

  await test.step('Deleting the schedule prevents future triggers and removes its schedule-owned history', async () => {
    expect((await request.delete(`${schedulesURL}/${schedule.id}`, { headers })).status()).toBe(200);
    expect(await data<Schedule[]>(await request.get(schedulesURL, { headers }))).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: schedule.id })]));
    expect((await request.post(`${schedulesURL}/${schedule.id}/trigger`, { headers })).status()).toBe(404);
    expect((await request.get(`${schedulesURL}/${schedule.id}/executions`, { headers })).status()).toBe(404);
    expect(await data<Backup[]>(await request.get(backupURL, { headers }))).toHaveLength(initialBackups.length + 2);
  });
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
