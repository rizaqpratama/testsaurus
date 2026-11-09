import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

const fixture = (name: string) => readFile(new URL(`../fixtures/features/recovery/${name}`, import.meta.url));
type Case = { id: number; title: string; content: string };

async function upload(page: Page, content: Buffer) {
  await page.getByRole('button', { name: 'Actions', exact: true }).click();
  await page.getByRole('button', { name: 'Import .feature', exact: true }).click();
  // Reusing the filename also verifies that choosing a corrected file can fire again.
  await page.getByRole('dialog', { name: 'Import .feature file', exact: true }).locator('input[type=file]').setInputFiles({ name: 'recovery.feature', mimeType: 'text/plain', buffer: content });
}

async function success(page: Page, count: number) {
  const dialog = page.getByRole('dialog', { name: 'Import complete', exact: true });
  await expect(dialog).toContainText(`${count} test case${count === 1 ? '' : 's'} imported successfully`);
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
}

test('J33: unusable feature and invalid outline leave the catalog unchanged; corrected same-filename UI retry succeeds', async ({ page, request, baseURL, catalog, member }) => {
  const { apiURL, headers } = member;
  const folderURL = `${apiURL}/projects/${catalog.project.id}/folders/${catalog.folder.id}`;
  await data(await request.patch(folderURL, { headers, data: { background: 'Background:\n Given the original import background' } }));
  const casesURL = `${apiURL}/folders/${catalog.folder.id}/test-cases`;
  const readCases = () => request.get(casesURL, { headers }).then(response => data<Case[]>(response));
  const before = await readCases();
  const originalFolder = await data<{ background: string }>(await request.get(folderURL, { headers }));
  const tagsURL = `${apiURL}/projects/${catalog.project.id}/tags`;
  const originalTags = await data(await request.get(tagsURL, { headers }));
  const assertUnchanged = async () => {
    expect(await readCases()).toEqual(before);
    expect((await data<{ background: string }>(await request.get(folderURL, { headers }))).background).toBe(originalFolder.background);
    expect(await data(await request.get(tagsURL, { headers }))).toEqual(originalTags);
    await expect(page.getByRole('dialog', { name: 'Import complete', exact: true })).toHaveCount(0);
  };
  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
  await test.step('Reject an unusable feature before background, tags or case writes', async () => {
    let attemptedWrites = 0;
    const observe = (request: import('@playwright/test').Request) => {
      if (request.method() !== 'GET' && ['/test-cases', `/folders/${catalog.folder.id}`, '/tags'].some(path => new URL(request.url()).pathname.endsWith(path))) attemptedWrites++;
    };
    page.on('request', observe);
    try {
      await upload(page, await fixture('unusable.feature'));
      await expect(page.getByText('Import failed. Make sure the file is a valid .feature file.', { exact: true })).toBeVisible();
      await assertUnchanged();
      expect(attemptedWrites).toBe(0);
    } finally { page.off('request', observe); }
    await page.reload();
    await assertUnchanged();
  });
  await test.step('Invalid outline examples are visibly rejected without retaining the case', async () => {
    const rejected = page.waitForResponse(response => response.url().endsWith(`/folders/${catalog.folder.id}/test-cases`) && response.request().method() === 'POST');
    await upload(page, await fixture('invalid-outline.feature'));
    expect((await rejected).status()).toBe(400);
    await expect(page.getByRole('main')).toContainText(/_idx/);
    await assertUnchanged();
    await page.reload();
    await assertUnchanged();
  });
  await test.step('Correct the content and retry the same filename through UI', async () => {
    await upload(page, await fixture('corrected.feature'));
    await success(page, 1);
    const after = await readCases();
    expect(after).toHaveLength(before.length + 1);
    expect(after.filter(item => before.some(original => original.id === item.id))).toEqual(before);
    const created = after.find(item => item.title === 'Corrected payment import')!;
    expect(created.content).toBe('Scenario: Corrected payment import\n    Given an eligible customer\n    When checkout is confirmed\n    Then the corrected payment is accepted');
    await expect(page.getByRole('main').getByText(created.title, { exact: true })).toBeVisible();
    expect((await data<{ background: string }>(await request.get(folderURL, { headers }))).background).toBe(originalFolder.background);
    expect(await data(await request.get(tagsURL, { headers }))).toEqual(originalTags);
  });
});

test('J34: partial UI import exposes its saved first case; failed-only retry adds exactly the missing case', async ({ page, request, baseURL, catalog, member }) => {
  const { apiURL, headers } = member;
  const readCases = () => request.get(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers }).then(response => data<Case[]>(response));
  const before = await readCases();
  const pattern = `**/folders/${catalog.folder.id}/test-cases`;
  let injected = 0;
  await page.route(pattern, async route => {
    const request = route.request();
    if (request.method() === 'POST' && request.postDataJSON()?.title === 'Second payment needs retry' && injected === 0) {
      injected++;
      await route.fulfill({ status: 503, headers: { 'access-control-allow-origin': baseURL! }, contentType: 'application/json', body: JSON.stringify({ error: { message: 'E2E second-case import temporarily unavailable' } }) });
    } else await route.continue();
  });
  await authenticate(page, request, baseURL!, member.sub);
  try {
    await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
    let first: Case;
    await test.step('Second case write fails visibly while the first successful write remains saved', async () => {
      await upload(page, await fixture('partial.feature'));
      await expect(page.getByText('E2E second-case import temporarily unavailable', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog', { name: 'Import complete', exact: true })).toHaveCount(0);
      expect(injected).toBe(1);
      await page.reload();
      const partial = await readCases();
      expect(partial).toHaveLength(before.length + 1);
      first = partial.find(item => item.title === 'First payment is saved')!;
      expect(first.content).toBe('Scenario: First payment is saved\n    Given the first payment\n    Then the first result is recorded');
      expect(partial.filter(item => item.title === 'Second payment needs retry')).toEqual([]);
      expect(partial.filter(item => before.some(original => original.id === item.id))).toEqual(before);
      await expect(page.getByRole('main').getByText(first.title, { exact: true })).toBeVisible();
      await expect(page.getByRole('main').getByText('Second payment needs retry', { exact: true })).toHaveCount(0);
    });
    await test.step('Retry only the unsaved scenario through UI and preserve the original successful case', async () => {
      await page.unroute(pattern);
      await upload(page, await fixture('retry-failed.feature'));
      await success(page, 1);
      const recovered = await readCases();
      expect(recovered).toHaveLength(before.length + 2);
      expect(recovered.find(item => item.id === first.id)).toEqual(first);
      expect(recovered.filter(item => before.some(original => original.id === item.id))).toEqual(before);
      for (const title of ['First payment is saved', 'Second payment needs retry']) {
        expect(recovered.filter(item => item.title === title)).toHaveLength(1);
        await expect(page.getByRole('main').getByText(title, { exact: true })).toBeVisible();
      }
      expect(recovered.find(item => item.title === 'Second payment needs retry')!.content).toBe('Scenario: Second payment needs retry\n    Given the second payment\n    Then the second result is recorded');
    });
  } finally { await page.unroute(pattern); }
});
