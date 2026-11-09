import { readFile } from 'node:fs/promises';
import { test, expect, data } from '../src/catalog-fixture';

type Fixture = {
  cucumberProjectId: string;
  scenarios: Array<{ id: string; name: string; folderId: string; folderName: string; content: string; priority: string; tags: Array<{ id: string; key: string; value: string }> }>;
  invalidScenario: { id: string; name: string; folderId: string; folderName: string; content: string; priority: string; tags: Array<{ id: string; key: string; value: string }> };
};
type TestSuite = { id: number };
type Folder = { id: number; name: string; parentId?: number | null; children?: Folder[] };
type TestCase = { id: number; title: string; content: string; folderId: number; metadata?: Array<{ key: string; value: string }>; automationTestCoverage?: string };
type RunItem = { id: number; testCaseId: number; parentOutlineId: number | null; outlineIdx: number | null; tcRefId: string | null; snapshotTitle: string };

const fixturePath = new URL('../fixtures/cucumber/v1/catalog.json', import.meta.url);
const flattenFolders = (folders: Folder[]): Folder[] => folders.flatMap(folder => [folder, ...flattenFolders(folder.children ?? [])]);

test('J16: local Gherkin import preserves hierarchy, outline rows, replay identity, and executable selection', async ({ request, catalog, member }) => {
  test.setTimeout(90_000);
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as Fixture;
  const suites = await data<TestSuite[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-suites`, { headers: member.headers }));
  const testSuiteId = suites[0].id;
  const importURL = `${member.apiURL}/projects/${catalog.project.id}/cucumber-import`;
  const importPayload = {
    cucumberProjectId: fixture.cucumberProjectId,
    importMode: 'selected-scenarios',
    testSuiteId,
    scenarios: fixture.scenarios,
    scenarioFolderPaths: {
      [fixture.scenarios[0].id]: ['Checkout', 'Payments'],
      [fixture.scenarios[1].id]: ['Checkout', 'Refunds'],
    },
  };

  await test.step('Member imports the versioned Gherkin fixture into its nested folder paths', async () => {
    const result = await data<{ imported: number; skipped: number; foldersCreated: number; foldersReused: number; failures: unknown[] }>(await request.post(importURL, {
      headers: member.headers, data: importPayload,
    }));
    // The shared catalog fixture already owns the Checkout root folder.
    expect(result).toMatchObject({ imported: 2, skipped: 0, foldersCreated: 2, foldersReused: 2, failures: [] });

    const folderTree = await data<Folder[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders`, { headers: member.headers }));
    const folders = flattenFolders(folderTree);
    const checkout = folders.find(folder => folder.name === 'Checkout');
    expect(checkout).toBeDefined();
    const payments = folders.find(folder => folder.name === 'Payments');
    const refunds = folders.find(folder => folder.name === 'Refunds');
    expect(checkout!.children?.map(folder => folder.name).sort()).toEqual(['Payments', 'Refunds']);

    const importedCases = await Promise.all([payments, refunds].map(async folder =>
      data<TestCase[]>(await request.get(`${member.apiURL}/folders/${folder!.id}/test-cases`, { headers: member.headers })),
    ));
    const outline = importedCases.flat().find(item => item.title === fixture.scenarios[0].name)!;
    expect(outline).toMatchObject({ folderId: payments!.id, content: fixture.scenarios[0].content });
    expect(outline.metadata!.map(({ key, value }) => ({ key, value }))).toEqual(expect.arrayContaining([
      { key: 'cucumberStudioId', value: fixture.scenarios[0].id },
      { key: 'cucumberStudioProjectId', value: fixture.cucumberProjectId },
      { key: 'cucumber_tag_coverage', value: 'auto' },
    ]));
    expect(outline.automationTestCoverage).toBe('auto');
    expect(importedCases.flat().find(item => item.title === fixture.scenarios[1].name)?.folderId).toBe(refunds!.id);
  });

  await test.step('Repeated import follows the migration contract without duplicate folders or cases', async () => {
    const replay = await data<{ imported: number; skipped: number; foldersCreated: number; foldersReused: number; failures: unknown[] }>(await request.post(importURL, {
      headers: member.headers, data: importPayload,
    }));
    // Imported source records are skipped before destination path resolution.
    expect(replay).toMatchObject({ imported: 0, skipped: 2, foldersCreated: 0, foldersReused: 0, failures: [] });
    const folders = flattenFolders(await data<Folder[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders`, { headers: member.headers })));
    expect(folders.filter(folder => ['Checkout', 'Payments', 'Refunds'].includes(folder.name))).toHaveLength(3);
    const paymentFolder = folders.find(folder => folder.name === 'Payments')!;
    const cases = await data<TestCase[]>(await request.get(`${member.apiURL}/folders/${paymentFolder.id}/test-cases`, { headers: member.headers }));
    expect(cases.filter(item => item.title === fixture.scenarios[0].name)).toHaveLength(1);
  });

  await test.step('Imported Scenario Outline expands to the two requested executable rows', async () => {
    const folders = flattenFolders(await data<Folder[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders`, { headers: member.headers })));
    const paymentFolder = folders.find(folder => folder.name === 'Payments')!;
    const cases = await data<TestCase[]>(await request.get(`${member.apiURL}/folders/${paymentFolder.id}/test-cases`, { headers: member.headers }));
    const outline = cases.find(item => item.title === fixture.scenarios[0].name)!;
    const run = await data<{ id: number; items: RunItem[] }>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/test-runs`, {
      headers: member.headers,
      data: { name: 'Imported outline rows', executionMode: 'manual', testSuiteId, testCaseIds: [outline.id], outlineSelections: [{ testCaseId: outline.id, rowIndexes: [0, 1] }] },
    }));
    const parent = run.items.find(item => item.parentOutlineId === null && item.testCaseId === outline.id);
    expect(parent).toBeDefined();
    const rows = run.items.filter(item => item.parentOutlineId === parent!.id).sort((a, b) => a.outlineIdx! - b.outlineIdx!);
    expect(rows.map(item => ({ index: item.outlineIdx, title: item.snapshotTitle, ref: item.tcRefId }))).toEqual([
      { index: 0, title: 'authorize card payment', ref: expect.stringMatching(/#0$/) },
      { index: 1, title: 'authorize wallet payment', ref: expect.stringMatching(/#1$/) },
    ]);
  });
});

test('J16: invalid import destination is rejected without changing catalog state', async ({ request, catalog, member }) => {
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8')) as Fixture;
  const foldersBefore = await data<Folder[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders`, { headers: member.headers }));
  const casesBefore = await data<TestCase[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: member.headers }));
  const response = await request.post(`${member.apiURL}/projects/${catalog.project.id}/cucumber-import`, {
    headers: member.headers,
    data: {
      cucumberProjectId: fixture.cucumberProjectId,
      importMode: 'selected-scenarios',
      testSuiteId: 999_999_999,
      scenarios: [fixture.invalidScenario],
      scenarioFolderPaths: { [fixture.invalidScenario.id]: ['Invalid'] },
    },
  });
  expect(response.status()).toBe(404);
  const foldersAfter = await data<Folder[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/folders`, { headers: member.headers }));
  const casesAfter = await data<TestCase[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-cases`, { headers: member.headers }));
  expect(foldersAfter).toEqual(foldersBefore);
  expect(casesAfter).toEqual(casesBefore);
});
