import { readFile } from 'node:fs/promises';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Project = { id: number; name: string; slug: string; tcPrefix: string };
type Backup = { id: number; status: string; checksumSha256: string; sizeBytes: number };
type Folder = { id: number; name: string; children?: Folder[] };
type Case = { id: number; title: string; content: string };
type Artifact = { id: number; storedName: string; originalName: string };
type Item = { id: number; testCaseId: number; executionStatus: string; notes: string; snapshotTitle: string; artifacts: Artifact[] };
type Run = { id: number; name: string; items: Item[] };
const flatten = (folders: Folder[]): Folder[] => folders.flatMap(folder => [folder, ...flatten(folder.children ?? [])]);

test('J18: create/download/restore backup through UI with remapped relationships, execution evidence and exact file bytes', async ({ page, request, baseURL, catalog, admin, member, outsider }) => {
  const { apiURL, headers } = admin;
  const suites = await data<Array<{ id: number }>>(await request.get(`${apiURL}/projects/${catalog.project.id}/test-suites`, { headers }));
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, { headers, data: { name: 'Backup relationship fixture', executionMode: 'manual', testSuiteId: suites[0].id, testCaseIds: [catalog.testCase.id] } }));
  await data(await request.patch(`${apiURL}/runs/${run.id}/items/${run.items[0].id}`, { headers, data: { executionStatus: 'failed', notes: 'Backup evidence fixture', stepStatuses: [{ index: 0, status: 'failed' }] } }));
  const bytes = Buffer.from('E2E restore evidence\nExact attachment bytes\n');
  const sourceArtifact = await data<Artifact>(await request.post(`${apiURL}/test-run-items/${run.items[0].id}/artifacts`, { headers, multipart: { file: { name: 'restore-evidence.txt', mimeType: 'text/plain', buffer: bytes } } }));
  const target = await data<Project>(await request.post(`${apiURL}/projects`, { headers, data: { name: `E2E restore ${Date.now()}`, tcPrefix: `RST${String(Date.now()).slice(-7)}` } }));
  await authenticate(page, request, baseURL!);
  let archive: Buffer;
  try {
    await test.step('Create and download the backup from the source project settings UI', async () => {
      await page.goto(`/projects/${catalog.project.id}/settings/backup`);
      const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/backups`) && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Create Backup', exact: true }).click();
      const backup = await data<Backup>(await created);
      expect(backup).toMatchObject({ status: 'completed' });
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      const downloaded = await download;
      archive = await readFile((await downloaded.path())!);
      expect(archive.byteLength).toBe(backup.sizeBytes);
      expect(backup.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    });
    await test.step('Validate the archive and confirm destructive restore through the target project UI', async () => {
      await page.goto(`/projects/${target.id}/settings/backup`);
      await page.locator('input[type=file]').setInputFiles({ name: 'backup.zip', mimeType: 'application/zip', buffer: archive });
      await expect(page.getByRole('button', { name: 'Restore Backup', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: 'Validate Backup', exact: true }).click();
      await expect(page.getByText('Schema v1. Restore can proceed.', { exact: true })).toBeVisible();
      await page.getByPlaceholder(target.name, { exact: true }).fill(target.name);
      const restored = page.waitForResponse(response => response.url().endsWith(`/projects/${target.id}/restore`) && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Restore Backup', exact: true }).click();
      expect(await data(await restored)).toMatchObject({ projectId: target.id, warnings: [] });
      await expect(page.getByText(/Restore finished at/)).toBeVisible();
    });
    await test.step('Restored catalog, member access, execution evidence and protected artifact bytes remain usable', async () => {
      const targetAfter = await data<Project>(await request.get(`${apiURL}/projects/${target.id}`, { headers }));
      expect(targetAfter).toMatchObject({ slug: target.slug, tcPrefix: target.tcPrefix });
      const folders = flatten(await data<Folder[]>(await request.get(`${apiURL}/projects/${target.id}/folders`, { headers })));
      const checkout = folders.find(folder => folder.name === catalog.folder.name)!;
      expect(checkout.id).not.toBe(catalog.folder.id);
      const cases = await data<Case[]>(await request.get(`${apiURL}/folders/${checkout.id}/test-cases`, { headers }));
      const restoredCase = cases.find(item => item.title === catalog.testCase.title)!;
      expect(restoredCase).toMatchObject({ title: catalog.testCase.title, content: catalog.testCase.content });
      expect(restoredCase.id).not.toBe(catalog.testCase.id);
      const runs = await data<Run[]>(await request.get(`${apiURL}/projects/${target.id}/test-runs`, { headers }));
      const restoredRunSummary = runs.find(item => item.name === run.name)!;
      const restoredRun = await data<Run>(await request.get(`${apiURL}/test-runs/${restoredRunSummary.id}`, { headers }));
      expect(restoredRun.id).not.toBe(run.id);
      const restoredItem = restoredRun.items.find(item => item.testCaseId === restoredCase.id)!;
      expect(restoredItem).toMatchObject({ snapshotTitle: catalog.testCase.title, executionStatus: 'failed', notes: 'Backup evidence fixture' });
      const artifact = restoredItem.artifacts.find(item => item.originalName === 'restore-evidence.txt')!;
      expect(artifact.storedName).not.toBe(sourceArtifact.storedName);
      const downloaded = await request.get(`${new URL(apiURL).origin}/uploads/${artifact.storedName}`, { headers: member.headers });
      expect(downloaded.status()).toBe(200);
      expect(await downloaded.body()).toEqual(bytes);
      expect((await request.get(`${new URL(apiURL).origin}/uploads/${artifact.storedName}`, { headers: outsider.headers })).status()).toBe(403);
      expect(await data(await request.get(`${apiURL}/test-cases/${catalog.testCase.id}`, { headers }))).toMatchObject({ title: catalog.testCase.title, content: catalog.testCase.content });
      expect(await (await request.get(`${new URL(apiURL).origin}/uploads/${sourceArtifact.storedName}`, { headers })).body()).toEqual(bytes);
      await page.goto(`/projects/${target.id}/test-runs/${restoredRun.id}/test-cases/${restoredCase.id}?item=${restoredItem.id}`);
      await expect(page.getByTestId(`item-status-${restoredItem.id}`)).toContainText('Failed');
      await expect(page.getByPlaceholder('Add notes…', { exact: true })).toHaveValue('Backup evidence fixture');
    });
  } finally {
    expect((await request.delete(`${apiURL}/projects/${target.id}`, { headers })).ok()).toBeTruthy();
  }
});

test('J18: invalid ZIP validation through UI cannot alter the target catalog', async ({ page, request, baseURL, catalog, admin }) => {
  const before = await data<Case[]>(await request.get(`${admin.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: admin.headers }));
  await authenticate(page, request, baseURL!);
  await page.goto(`/projects/${catalog.project.id}/settings/backup`);
  await page.locator('input[type=file]').setInputFiles({ name: 'broken.zip', mimeType: 'application/zip', buffer: Buffer.from('PK invalid truncated E2E archive') });
  const validated = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/restore/validate`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Validate Backup', exact: true }).click();
  expect((await validated).status()).toBe(400);
  await expect(page.getByRole('button', { name: 'Restore Backup', exact: true })).toBeDisabled();
  expect(await data<Case[]>(await request.get(`${admin.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: admin.headers }))).toEqual(before);
});
