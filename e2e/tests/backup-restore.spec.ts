import { test, expect, data } from '../src/catalog-fixture';

type Project = { id: number; name: string };
type Backup = { id: number; status: string; checksumSha256: string; sizeBytes: number };
type Folder = { id: number; name: string; children?: Folder[] };
type TestCase = { id: number; title: string; content: string };
type Run = { id: number; name: string; items: Array<{ testCaseId: number; snapshotTitle: string }> };
const flatten = (folders: Folder[]): Folder[] => folders.flatMap(folder => [folder, ...flatten(folder.children ?? [])]);

test('J18: project backup restores usable catalog and execution relationships with remapped IDs', async ({ request, catalog, admin, member }) => {
  const suites = await data<Array<{ id: number }>>(await request.get(`${admin.apiURL}/projects/${catalog.project.id}/test-suites`, { headers: admin.headers }));
  const run = await data<{ id: number }>(await request.post(`${admin.apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: admin.headers,
    data: { name: 'Backup relationship fixture', executionMode: 'manual', testSuiteId: suites[0].id, testCaseIds: [catalog.testCase.id] },
  }));
  const backupsURL = `${admin.apiURL}/projects/${catalog.project.id}/backups`;
  const backup = await data<Backup>(await request.post(backupsURL, { headers: admin.headers, data: {} }));
  expect(backup).toMatchObject({ status: 'completed' });
  expect(backup.sizeBytes).toBeGreaterThan(0);
  expect(backup.checksumSha256).toMatch(/^[a-f0-9]{64}$/);

  const project = await data<Project>(await request.post(`${admin.apiURL}/projects`, {
    headers: admin.headers,
    data: { name: `E2E restore ${Date.now()}`, tcPrefix: `RST${String(Date.now()).slice(-7)}` },
  }));
  try {
    await test.step('Downloaded archive validates for the new target project', async () => {
      const downloaded = await request.get(`${backupsURL}/${backup.id}/download`, { headers: admin.headers });
      expect(downloaded.status()).toBe(200);
      const archive = await downloaded.body();
      expect(archive.byteLength).toBe(backup.sizeBytes);
      const validation = await data<{ canRestore: boolean; sourceProjectName: string; targetProjectId: number; sections: Record<string, number>; missingFiles: string[] }>(await request.post(`${admin.apiURL}/projects/${project.id}/restore/validate`, {
        headers: admin.headers,
        multipart: { file: { name: 'backup.zip', mimeType: 'application/zip', buffer: archive } },
      }));
      expect(validation).toMatchObject({ canRestore: true, sourceProjectName: catalog.project.name, targetProjectId: project.id, missingFiles: [] });
      expect(validation.sections.testCases).toBeGreaterThanOrEqual(1);
      expect(validation.sections.testRuns).toBeGreaterThanOrEqual(1);

      await test.step('Restore remaps source case/folder/run IDs and restores member access', async () => {
        const restoreResponse = await request.post(`${admin.apiURL}/projects/${project.id}/restore`, {
          headers: admin.headers,
          multipart: { file: { name: 'backup.zip', mimeType: 'application/zip', buffer: archive } },
        });
        const restoreEnvelope = await restoreResponse.json();
        expect(restoreResponse.status(), JSON.stringify(restoreEnvelope)).toBe(201);
        const restored = restoreEnvelope.data as { projectId: number; warnings: string[] };
        expect(restored).toMatchObject({ projectId: project.id, warnings: [] });
        const folders = flatten(await data<Folder[]>(await request.get(`${admin.apiURL}/projects/${project.id}/folders`, { headers: admin.headers })));
        const checkout = folders.find(folder => folder.name === catalog.folder.name);
        expect(checkout).toBeDefined();
        const cases = await data<TestCase[]>(await request.get(`${admin.apiURL}/folders/${checkout!.id}/test-cases`, { headers: admin.headers }));
        const restoredCase = cases.find(item => item.title === catalog.testCase.title)!;
        expect(restoredCase).toMatchObject({ title: catalog.testCase.title, content: catalog.testCase.content });
        expect(restoredCase.id).not.toBe(catalog.testCase.id);
        const restoredRuns = await data<Run[]>(await request.get(`${admin.apiURL}/projects/${project.id}/test-runs`, { headers: admin.headers }));
        const restoredRun = restoredRuns.find(item => item.name === 'Backup relationship fixture')!;
        expect(restoredRun).toBeDefined();
        expect(restoredRun.id).not.toBe(run.id);
        expect(restoredRun.items).toEqual(expect.arrayContaining([expect.objectContaining({ testCaseId: restoredCase.id, snapshotTitle: catalog.testCase.title })]));
        expect((await request.get(`${member.apiURL}/test-cases/${restoredCase.id}`, { headers: member.headers })).status()).toBe(200);
      });
    });
  } finally {
    expect((await request.delete(`${admin.apiURL}/projects/${project.id}`, { headers: admin.headers })).ok()).toBeTruthy();
  }
});
