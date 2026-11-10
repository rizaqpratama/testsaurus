import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Suite = { id: number; name: string };
type Folder = { id: number; name: string; children?: Folder[] };
type Case = { id: number; title: string; folderId: number; sequence?: number };
const flatten = (folders: Folder[]): Folder[] => folders.flatMap(folder => [folder, ...flatten(folder.children ?? [])]);

test('J20: create and rename suite/folder hierarchy and move cases through UI', async ({ page, request, baseURL, catalog, member }) => {
  // Many UI round trips: the 60s default is too tight on a loaded stack.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  await authenticate(page, request, baseURL!, member.sub);
  let suite: Suite;
  let parent: Folder;
  let nested!: Folder;
  let destination: Folder;
  const createFolder = async (name: string, parentFolder?: Folder): Promise<Folder> => {
    if (parentFolder) {
      await page.goto(`/projects/${catalog.project.id}/folders/${parentFolder.id}?suiteId=${suite.id}`);
      await page.getByRole('button', { name: 'Actions', exact: true }).click();
      await page.getByRole('button', { name: 'Add Folder', exact: true }).click();
    } else await page.getByRole('button', { name: 'Add Root Directory', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. Authentication').fill(name);
    const created = page.waitForResponse(response => new URL(response.url()).pathname === new URL(`${base}/folders`).pathname && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    const folder = await data<Folder>(await created);
    await expect(dialog).not.toBeVisible();
    return folder;
  };
  await test.step('Create a suite and nested folder tree through browser forms', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-cases`);
    await page.getByRole('button', { name: 'New test suite', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. Mobile App').fill('QA migration suite');
    const created = page.waitForResponse(response => new URL(response.url()).pathname === new URL(`${base}/test-suites`).pathname && response.request().method() === 'POST');
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    suite = await data<Suite>(await created);
    await expect(dialog).not.toBeVisible();
    await page.goto(`/projects/${catalog.project.id}/test-cases?suiteId=${suite.id}`);
    await expect(page.getByRole('combobox').filter({ has: page.getByRole('option', { name: suite.name, exact: true }) })).toHaveValue(String(suite.id));
    parent = await createFolder('Migration root');
    nested = await createFolder('Migration nested', parent);
    destination = await createFolder('Migration ordered', parent);
  });
  const created: Case[] = [];
  for (const title of ['Alpha', 'Beta', 'Gamma']) created.push(await data<Case>(await request.post(`${member.apiURL}/folders/${nested.id}/test-cases`, { headers: member.headers, data: { title: `J20 ${title}`, content: `Scenario: ${title}` } })));
  await test.step('Rename suite and parent folder in UI, then move every case to the chosen destination', async () => {
    await page.goto(`/projects/${catalog.project.id}/folders/${parent.id}?suiteId=${suite.id}`);
    await page.getByRole('button', { name: 'Edit test suite', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('e.g. Mobile App').fill('QA migration suite reviewed');
    const renamed = page.waitForResponse(response => new URL(response.url()).pathname === new URL(`${base}/test-suites/${suite.id}`).pathname && response.request().method() === 'PATCH');
    await dialog.getByRole('button', { name: 'Update', exact: true }).click();
    expect((await renamed).ok()).toBeTruthy();
    await expect(dialog).not.toBeVisible();
    await page.getByRole('button', { name: 'Edit folder name', exact: true }).click();
    await dialog.getByPlaceholder('e.g. Authentication').fill('Migration reviewed');
    const folderRenamed = page.waitForResponse(response => new URL(response.url()).pathname === new URL(`${base}/folders/${parent.id}`).pathname && response.request().method() === 'PATCH');
    await dialog.getByRole('button', { name: 'Update', exact: true }).click();
    expect((await folderRenamed).ok()).toBeTruthy();
    for (const item of created) {
      await page.goto(`/projects/${catalog.project.id}/test-cases/${item.id}`);
      await page.getByRole('button', { name: 'Move', exact: true }).click();
      await dialog.getByRole('button', { name: destination.name, exact: true }).click();
      const moved = page.waitForResponse(response => response.url().endsWith(`/test-cases/${item.id}`) && response.request().method() === 'PATCH');
      await dialog.getByRole('button', { name: 'Move here', exact: true }).click();
      expect((await moved).ok()).toBeTruthy();
      await expect(dialog).not.toBeVisible();
    }
    expect(await data<Case[]>(await request.get(`${member.apiURL}/folders/${nested.id}/test-cases`, { headers: member.headers }))).toHaveLength(0);
  });
  await test.step('The renamed suite, the folder hierarchy and the moved cases persist', async () => {
    await page.reload();
    const inDestination = await data<Case[]>(await request.get(`${member.apiURL}/folders/${destination.id}/test-cases`, { headers: member.headers }));
    expect(inDestination.map(item => item.id).sort()).toEqual(created.map(item => item.id).sort());
    expect(await data<Suite[]>(await request.get(`${base}/test-suites`, { headers: member.headers }))).toEqual(expect.arrayContaining([expect.objectContaining({ id: suite.id, name: 'QA migration suite reviewed' })]));
    const hierarchy = flatten(await data<Folder[]>(await request.get(`${base}/folders?testSuiteId=${suite.id}`, { headers: member.headers })));
    expect(hierarchy.map(folder => folder.name)).toEqual(expect.arrayContaining(['Migration reviewed', 'Migration nested', 'Migration ordered']));
  });
});

test('J50: dragging cases into a new manual order persists it after reload', async ({ page, request, baseURL, catalog, member }) => {
  // Two native drags plus reloads: the 60s default is too tight on a loaded stack.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  // Prerequisite data comes from the API; only the drag itself is under test.
  const [suite] = await data<Suite[]>(await request.get(`${base}/test-suites`, { headers: member.headers }));
  const ordered = await data<Folder>(await request.post(`${base}/folders`, { headers: member.headers, data: { name: 'J50 ordered', testSuiteId: suite.id } }));
  const created: Case[] = [];
  for (const title of ['Alpha', 'Beta', 'Gamma']) created.push(await data<Case>(await request.post(`${member.apiURL}/folders/${ordered.id}/test-cases`, { headers: member.headers, data: { title: `J50 ${title}`, content: `Scenario: ${title}` } })));
  await authenticate(page, request, baseURL!, member.sub);
  await test.step('Drag cases into reverse order, reload and verify the persisted order', async () => {
    await page.goto(`/projects/${catalog.project.id}/folders/${ordered.id}?suiteId=${suite.id}`);
    await page.getByRole('combobox', { name: 'Sort test cases by', exact: true }).click();
    await page.getByRole('option', { name: 'Manual', exact: true }).click();
    const row = (title: string) => page.getByRole('main').locator('[draggable=true]').filter({ has: page.getByText(title, { exact: true }) });
    await expect(page.getByRole('main').getByText(`by ${member.sessionUser.name}`, { exact: true }).first()).toBeVisible();
    for (const [title, expectedOrder] of [
      ['J50 Gamma', [/J50 Gamma/, /J50 Alpha/, /J50 Beta/]],
      ['J50 Beta', [/J50 Gamma/, /J50 Beta/, /J50 Alpha/]],
    ] as const) {
      const reordered = page.waitForResponse(response => response.url().endsWith(`/folders/${ordered.id}/test-cases/order`) && response.request().method() === 'PUT', { timeout: 10000 });
      // Actor metadata can shift this list while loading. Resolve the live drop
      // target after drag start instead of reusing coordinates from before it.
      const source = row(title);
      const target = row('J50 Alpha');
      await source.hover({ position: { x: 8, y: 16 } });
      const sourceBox = await source.boundingBox();
      expect(sourceBox).not.toBeNull();
      await page.mouse.down();
      try {
        await page.mouse.move(sourceBox!.x + 28, sourceBox!.y + 16, { steps: 4 });
        await expect(source).toHaveClass(/opacity-40/);
        await target.hover({ position: { x: 8, y: 16 } });
        await target.hover({ position: { x: 10, y: 18 } });
      } finally { await page.mouse.up(); }
      expect((await reordered).ok()).toBeTruthy();
      await expect(page.getByRole('main').locator('[draggable=true]')).toHaveText([...expectedOrder]);
    }
    await page.reload();
    // The idle gap during reload can leave the API client with a connection the server already closed; retry that read.
    await expect(async () => {
      const afterReload = await data<Case[]>(await request.get(`${member.apiURL}/folders/${ordered.id}/test-cases`, { headers: member.headers }));
      expect(afterReload.map(item => item.id)).toEqual(created.map(item => item.id).reverse());
    }).toPass({ timeout: 15_000 });
    await expect(page.getByRole('main').locator('[draggable=true]')).toHaveText([/J50 Gamma/, /J50 Beta/, /J50 Alpha/]);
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
