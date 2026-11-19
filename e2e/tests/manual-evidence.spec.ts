import { readFile } from 'node:fs/promises';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Artifact = { id: number; originalName: string; storedName: string; stepIndex: number | null; stepKey: string | null };
type Item = { id: number; testCaseId: number; notes: string | null; assignedTo: string | null; executionStatus: string; stepStatuses: unknown; artifacts: Artifact[] };
type Run = { id: number; status: string; currentExecution: { id: number }; items: Item[] };

test('J32: notes, assignee and item/step attachment lifecycle through UI preserves execution results and control case', async ({ page, request, baseURL, catalog, member, reader }) => {
  const { apiURL, headers } = member;
  // Distinct names matter: the current assignment contract stores display names.
  const assignees = [[member, 'QA Evidence Owner'], [reader, 'QA Evidence Reviewer']] as const;
  for (const [actor, name] of assignees) await data(await request.post(`${apiURL}/users/sync`, { headers: actor.headers, data: { ...actor.sessionUser, name } }));
  const control = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers, data: { title: 'Untouched evidence control', content: 'Scenario: evidence control\n Given untouched data' } }));
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, { headers, data: { name: 'QA execution evidence', executionMode: 'manual', testCaseIds: [catalog.testCase.id, control.id] } }));
  const item = run.items.find(item => item.testCaseId === catalog.testCase.id)!;
  const originalControl = run.items.find(item => item.testCaseId === control.id)!;
  const readRun = () => request.get(`${apiURL}/test-runs/${run.id}`, { headers }).then(response => data<Run>(response));
  const readItem = async () => (await readRun()).items.find(record => record.id === item.id)!;
  await authenticate(page, request, baseURL!);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${catalog.testCase.id}?item=${item.id}`);
  const row = page.getByTestId(`expand-item-${item.id}`).locator('..').locator('..');
  const notes = row.getByPlaceholder('Add notes…');
  const savedItem = () => page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${item.id}`) && response.request().method() === 'PATCH');
  const saveNotes = async (text: string) => {
    await notes.fill(text);
    const saved = savedItem();
    await notes.blur();
    expect((await saved).ok()).toBeTruthy();
    await page.reload();
    await expect(notes).toHaveValue(text);
    expect((await readItem()).notes).toBe(text);
  };
  await test.step('Save multiline notes, edit and verify exact persisted text after reload', async () => {
    await saveNotes('Checkout inspected\nReceipt captured for review.');
    await saveNotes('Checkout rechecked\nUpdated evidence is ready.');
  });
  await test.step('Assign, reassign and clear through the project member picker', async () => {
    const picker = row.getByPlaceholder('Assignee').filter({ visible: true });
    for (const [, name] of assignees) {
      await picker.fill(name);
      const saved = savedItem();
      await row.getByRole('button').filter({ hasText: name }).click();
      expect((await saved).ok()).toBeTruthy();
      await page.reload();
      await expect(picker).toHaveValue(name);
      expect((await readItem()).assignedTo).toBe(name);
    }
    await picker.fill('');
    const cleared = savedItem();
    await picker.blur();
    expect((await cleared).ok()).toBeTruthy();
    await page.reload();
    await expect(picker).toHaveValue('');
    expect((await readItem()).assignedTo).toBe('');
  });
  const files = [
    { name: 'execution-evidence.txt', buffer: Buffer.from('Execution evidence\nExact checkout receipt bytes.\n'), stepIndex: null },
    { name: 'step-evidence.txt', buffer: Buffer.from('Step evidence\nGiven a cart was inspected.\n'), stepIndex: 0 },
  ];
  const uploaded: Artifact[] = [];
  await test.step('Upload item-level and step-level evidence through their own browser controls', async () => {
    for (const file of files) {
      const chooser = page.waitForEvent('filechooser');
      if (file.stepIndex === null) await row.getByRole('button', { name: '+ Upload', exact: true }).click();
      else await row.getByTitle('Attach file to this step', { exact: true }).nth(file.stepIndex).click();
      const saved = page.waitForResponse(response => response.url().endsWith(`/test-run-items/${item.id}/artifacts`) && response.request().method() === 'POST');
      await (await chooser).setFiles({ name: file.name, mimeType: 'text/plain', buffer: file.buffer });
      uploaded.push(await data<Artifact>(await saved));
      await page.reload();
      await expect(row.getByRole('button', { name: file.name, exact: true })).toBeVisible();
      const artifact = (await readItem()).artifacts.find(artifact => artifact.originalName === file.name)!;
      expect(artifact.stepIndex).toBe(file.stepIndex);
      if (file.stepIndex !== null) {
        const step = row.getByTestId(`step-status-${item.id}-0-passed`).locator('..').locator('..').locator('..');
        await expect(step.getByRole('button', { name: file.name, exact: true })).toBeVisible();
      }
    }
    expect((await readItem()).artifacts).toHaveLength(2);
    await expect(row.getByRole('button', { name: 'Attachments (1)', exact: true })).toBeVisible();
  });
  await test.step('Preview both attachments and download their exact bytes through the authenticated browser proxy', async () => {
    for (const file of files) {
      await row.getByRole('button', { name: file.name, exact: true }).click();
      await expect(page.getByText(file.buffer.toString(), { exact: true })).toBeVisible();
      const event = page.waitForEvent('download');
      await page.getByRole('link', { name: 'Download', exact: true }).click();
      const downloaded = await event;
      expect(downloaded.suggestedFilename()).toBe(file.name);
      expect(await readFile((await downloaded.path())!)).toEqual(file.buffer);
      await page.getByRole('button', { name: 'Close attachment preview', exact: true }).click();
    }
  });
  await test.step('Delete each attachment and clear notes through UI; stale artifact URLs return no bytes', async () => {
    for (const artifact of uploaded) {
      const deleted = page.waitForResponse(response => response.url().endsWith(`/test-run-artifacts/${artifact.id}`) && response.request().method() === 'DELETE');
      await row.getByRole('button', { name: `Delete attachment ${artifact.originalName}`, exact: true }).click();
      expect((await deleted).ok()).toBeTruthy();
      await page.reload();
      await expect(row.getByRole('button', { name: artifact.originalName, exact: true })).toHaveCount(0);
      expect((await readItem()).artifacts.map(record => record.id)).not.toContain(artifact.id);
      expect((await page.request.get(`/api/artifacts/${artifact.storedName}`)).status()).toBe(403);
    }
    await saveNotes('');
  });
  await test.step('Evidence edits leave verdicts, steps, summary and the unrelated control item unchanged', async () => {
    const after = await readRun();
    expect(after.status).toBe('not_started');
    for (const record of after.items) expect(record).toMatchObject({ executionStatus: 'not_executed', stepStatuses: null });
    const controlAfter = after.items.find(record => record.id === originalControl.id)!;
    expect(controlAfter).toEqual(originalControl);
    const execution = await data<{ summary: unknown }>(await request.get(`${apiURL}/test-runs/${run.id}/executions/${run.currentExecution.id}`, { headers }));
    expect(execution.summary).toEqual({ total: 2, executed: 0, byExecutionStatus: { not_executed: 2 } });
    expect((await readItem()).artifacts).toEqual([]);
  });
});
