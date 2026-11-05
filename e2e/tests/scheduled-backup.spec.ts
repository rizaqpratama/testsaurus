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
    expect(await data<Execution[]>(await request.get(`${schedulesURL}/${schedule.id}/executions`, { headers }))).toHaveLength(0);
    expect(await data<Backup[]>(await request.get(backupURL, { headers }))).toHaveLength(initialBackups.length + 2);
  });
});
