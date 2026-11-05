import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';

type Suite = { id: number; name: string };
type Folder = { id: number; name: string; children?: Folder[] };
type Case = { id: number; title: string; folderId: number; sequence?: number };
const flatten = (folders: Folder[]): Folder[] => folders.flatMap(folder => [folder, ...flatten(folder.children ?? [])]);

test('J20: suite and folder hierarchy edits, case moves and ordering survive reload', async ({ request, catalog, member }) => {
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  const suite = await data<Suite>(await request.post(`${base}/test-suites`, {
    headers: member.headers, data: { name: `E2E suite ${randomUUID().slice(0, 8)}`, position: 2 },
  }));
  const parent = await data<Folder>(await request.post(`${base}/folders`, {
    headers: member.headers, data: { name: 'Migration root', testSuiteId: suite.id },
  }));
  const nested = await data<Folder>(await request.post(`${base}/folders`, {
    headers: member.headers, data: { name: 'Migration nested', testSuiteId: suite.id, parentId: parent.id },
  }));
  const destination = await data<Folder>(await request.post(`${base}/folders`, {
    headers: member.headers, data: { name: 'Migration ordered', testSuiteId: suite.id, parentId: parent.id },
  }));
  const created = await Promise.all(['Alpha', 'Beta', 'Gamma'].map(async title =>
    data<Case>(await request.post(`${member.apiURL}/folders/${nested.id}/test-cases`, {
      headers: member.headers, data: { title: `J20 ${title}`, content: `Scenario: ${title}` },
    })),
  ));

  await test.step('Member renames suite/folder and moves cases into the target folder', async () => {
    const renamedSuite = await data<Suite>(await request.patch(`${base}/test-suites/${suite.id}`, {
      headers: member.headers, data: { name: `${suite.name} reviewed` },
    }));
    expect(renamedSuite.name).toBe(`${suite.name} reviewed`);
    const renamedFolder = await data<Folder>(await request.patch(`${base}/folders/${parent.id}`, {
      headers: member.headers, data: { name: 'Migration reviewed' },
    }));
    expect(renamedFolder.name).toBe('Migration reviewed');
    for (const item of created) {
      const moved = await request.patch(`${member.apiURL}/test-cases/${item.id}`, { headers: member.headers, data: { folderId: destination.id } });
      expect(moved.ok()).toBeTruthy();
    }
    expect(await data<Case[]>(await request.get(`${member.apiURL}/folders/${nested.id}/test-cases`, { headers: member.headers }))).toHaveLength(0);
    expect(await data<Case[]>(await request.get(`${member.apiURL}/folders/${destination.id}/test-cases`, { headers: member.headers }))).toHaveLength(3);
  });

  await test.step('Complete reorder persists and project hierarchy reload retains its suite scope', async () => {
    const ordered = created.map(item => item.id).reverse();
    expect(await data<{ reordered: number }>(await request.put(`${member.apiURL}/folders/${destination.id}/test-cases/order`, {
      headers: member.headers, data: { orderedIds: ordered },
    }))).toMatchObject({ reordered: 3 });
    const afterReload = await data<Case[]>(await request.get(`${member.apiURL}/folders/${destination.id}/test-cases`, { headers: member.headers }));
    expect(afterReload.map(item => item.id)).toEqual(ordered);
    const suites = await data<Suite[]>(await request.get(`${base}/test-suites`, { headers: member.headers }));
    expect(suites.find(item => item.id === suite.id)?.name).toBe(`${suite.name} reviewed`);
    const hierarchy = flatten(await data<Folder[]>(await request.get(`${base}/folders?testSuiteId=${suite.id}`, { headers: member.headers })));
    expect(hierarchy.map(folder => folder.name)).toEqual(expect.arrayContaining(['Migration reviewed', 'Migration nested', 'Migration ordered']));
  });
});

test('J20: member cannot move a case into an unauthorized project folder', async ({ request, catalog, otherCatalog, member }) => {
  const response = await request.patch(`${member.apiURL}/test-cases/${catalog.testCase.id}`, {
    headers: member.headers, data: { folderId: otherCatalog.folder.id },
  });
  expect(response.status()).toBe(403);
  expect(await data<Case>(await request.get(`${member.apiURL}/test-cases/${catalog.testCase.id}`, { headers: member.headers }))).toMatchObject({
    id: catalog.testCase.id, folderId: catalog.folder.id, title: catalog.testCase.title,
  });
});
