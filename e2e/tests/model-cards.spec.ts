import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { restoreOwnedModelDefault } from '../src/lifecycle-fixture';

type Card = { id: number; displayName: string; provider: string; model: string; hasSecret: boolean };
type SavedSession = { selectedModelCardId: number | null; messages: Array<{ role: string; usedLlmModelCardId: number | null }> };

test('J28: create personal BYOK card, select it for browser chat and delete it through UI with ownership enforced', async ({ page, browser, request, baseURL, catalog, admin, member, outsider }) => {
  const { apiURL } = member;
  const cardsURL = `${apiURL}/users/me/llm-model-cards`;
  const secret = 'e2e-fixture-key';
  await authenticate(page, request, baseURL!, member.sub);
  let card: Card;
  await test.step('Create a personal card using the deterministic provider model picker', async () => {
    await page.goto('/settings/llm-models');
    await page.getByLabel('Display name', { exact: true }).fill('QA personal deterministic model');
    await page.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('gemini');
    await page.getByLabel('API key', { exact: true }).fill(secret);
    await expect(page.getByRole('combobox', { name: 'Model', exact: true }).getByRole('option', { name: 'E2E deterministic Gemini', exact: true })).toBeAttached();
    await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('gemini-3.6-flash');
    const created = page.waitForResponse(response => response.url().endsWith('/users/me/llm-model-cards') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Save card', exact: true }).click();
    card = await data<Card>(await created);
    expect(card).toMatchObject({ provider: 'gemini', model: 'gemini-3.6-flash', hasSecret: true });
    expect(JSON.stringify(card)).not.toContain(secret);
    await expect(page.getByLabel('API key', { exact: true })).toHaveValue('');
    await page.reload();
    await expect(page.getByText(card.displayName, { exact: true })).toBeVisible();
  });
  let session: { id: number };
  await test.step('Select the saved card in the assistant UI and send a real browser chat turn', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-cases`);
    await page.getByRole('button', { name: /Ask Tessa/ }).click();
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/ai/sessions`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    session = await data(await created);
    await page.getByRole('combobox').filter({ hasText: 'Platform default' }).click();
    const selected = page.waitForResponse(response => response.url().endsWith(`/ai/sessions/${session.id}`) && response.request().method() === 'PATCH');
    await page.getByRole('option', { name: /QA personal deterministic model/ }).click();
    expect((await selected).ok()).toBeTruthy();
    await page.getByPlaceholder('Quick help or Workflow request…').fill('Explain the checkout policy.');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('The E2E product policy requires an eligible customer and a confirmed checkout before an order is accepted.', { exact: true })).toBeVisible();
    const readSaved = () => request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: member.headers }).then(response => data<SavedSession>(response));
    // Streamed text can render before the final assistant message commits.
    await expect.poll(async () => (await readSaved()).messages.filter(message => message.role === 'assistant').map(message => message.usedLlmModelCardId)).toEqual([card.id]);
    const persisted = await readSaved();
    expect(persisted.selectedModelCardId).toBe(card.id);
    expect(persisted.messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'assistant', usedLlmModelCardId: card.id })]));
    expect(JSON.stringify(persisted)).not.toContain(secret);
  });
  await test.step('Another project member cannot see the card in UI or select/edit/delete it through HTTP', async () => {
    const roles = await data<Array<{ id: number; name: string }>>(await request.get(`${apiURL}/roles`, { headers: admin.headers }));
    await data(await request.post(`${apiURL}/projects/${catalog.project.id}/members`, { headers: admin.headers, data: { userId: outsider.user.id, roleIds: [roles.find(role => role.name === 'Member')!.id] } }));
    const context = await browser.newContext({ baseURL: baseURL! });
    try {
      const otherPage = await context.newPage();
      await authenticate(otherPage, request, baseURL!, outsider.sub);
      await otherPage.goto('/settings/llm-models');
      await expect(otherPage.getByRole('heading', { name: 'Add personal card', exact: true })).toBeVisible();
      await expect(otherPage.getByText(card.displayName, { exact: true })).toHaveCount(0);
    } finally { await context.close(); }
    expect((await request.patch(`${cardsURL}/${card.id}`, { headers: outsider.headers, data: { displayName: 'Foreign rename' } })).status()).toBe(404);
    expect((await request.delete(`${cardsURL}/${card.id}`, { headers: outsider.headers })).status()).toBe(404);
    const otherSession = await data<{ id: number }>(await request.post(`${apiURL}/projects/${catalog.project.id}/ai/sessions`, { headers: outsider.headers, data: {} }));
    expect((await request.patch(`${apiURL}/ai/sessions/${otherSession.id}`, { headers: outsider.headers, data: { selectedModelCardId: card.id } })).status()).toBe(403);
    expect((await request.post(cardsURL, { headers: member.headers, data: { displayName: 'Invalid model', provider: 'gemini', model: 'unknown-model', secret: { apiKey: secret } } })).status()).toBe(400);
  });
  await test.step('Cancel removal, then confirm deletion in UI and reload the personal catalog', async () => {
    await page.goto('/settings/llm-models');
    const row = page.getByRole('listitem').filter({ hasText: card.displayName });
    await row.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.getByTestId('confirm-dialog-cancel').click();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Remove', exact: true }).click();
    const deleted = page.waitForResponse(response => response.url().endsWith(`/users/me/llm-model-cards/${card.id}`) && response.request().method() === 'DELETE');
    await page.getByTestId('confirm-dialog-confirm').click();
    expect((await deleted).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByText(card.displayName, { exact: true })).toHaveCount(0);
    expect(await data<Card[]>(await request.get(cardsURL, { headers: member.headers }))).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: card.id })]));
  });
});

test('J28: system model enablement and platform default govern browser selection and chat', async ({ page, browser, request, baseURL, catalog, admin, member }) => {
  const endpoint = `${admin.apiURL}/admin/llm-model-cards`;
  const before = await data<{ defaultSystemModelCardId: number | null; cards: Card[] }>(await request.get(`${admin.apiURL}/ai/llm-model-cards`, { headers: admin.headers }));
  await authenticate(page, request, baseURL!);
  let card: Card | undefined;
  const row = () => page.getByRole('row').filter({ hasText: card!.displayName });
  try {
    await test.step('Admin creates a disabled system card in UI; it is unavailable for member selection', async () => {
      await page.goto('/admin/llm-models');
      await page.getByLabel('Display name', { exact: true }).fill(`E2E UI system model ${Date.now()}`);
      await page.getByRole('combobox', { name: 'Provider', exact: true }).selectOption('gemini');
      await expect(page.getByRole('combobox', { name: 'Model', exact: true })).toBeEnabled();
      await page.getByRole('combobox', { name: 'Model', exact: true }).selectOption('gemini-3.6-flash');
      await page.getByRole('checkbox', { name: 'Enabled', exact: true }).uncheck();
      const created = page.waitForResponse(response => response.url().endsWith('/admin/llm-model-cards') && response.request().method() === 'POST');
      await page.getByRole('button', { name: 'Create', exact: true }).click();
      card = await data<Card>(await created);
      await expect(row().getByRole('button', { name: 'Set default', exact: true })).toBeDisabled();
      const catalogAfter = await data<{ cards: Card[] }>(await request.get(`${admin.apiURL}/ai/llm-model-cards`, { headers: member.headers }));
      expect(catalogAfter.cards.map(item => item.id)).not.toContain(card.id);
      const session = await data<{ id: number }>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/ai/sessions`, { headers: member.headers, data: {} }));
      expect((await request.patch(`${member.apiURL}/ai/sessions/${session.id}`, { headers: member.headers, data: { selectedModelCardId: card.id } })).status()).toBe(400);
      expect((await request.patch(`${endpoint}/${card.id}`, { headers: member.headers, data: { enabled: true } })).status()).toBe(403);
    });
    await test.step('Enable the card and set the platform default through UI; default cannot be disabled or deleted', async () => {
      const enabled = page.waitForResponse(response => response.url().endsWith(`/admin/llm-model-cards/${card!.id}`) && response.request().method() === 'PATCH');
      await row().getByRole('button', { name: 'Enable', exact: true }).click();
      expect((await enabled).ok()).toBeTruthy();
      const selected = page.waitForResponse(response => response.url().endsWith('/admin/llm-platform-settings') && response.request().method() === 'PUT');
      await row().getByRole('button', { name: 'Set default', exact: true }).click();
      expect(await data(await selected)).toMatchObject({ defaultSystemModelCardId: card!.id });
      await page.reload();
      await expect(row().getByText('Default', { exact: true })).toBeVisible();
      await expect(row().getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
      const disabled = page.waitForResponse(response => response.url().endsWith(`/admin/llm-model-cards/${card!.id}`) && response.request().method() === 'PATCH');
      await row().getByRole('button', { name: 'Disable', exact: true }).click();
      expect((await disabled).status()).toBe(400);
      await expect(page.getByText('Cannot disable the platform default model; set another default first', { exact: true })).toBeVisible();
    });
    await test.step('A fresh member browser chat uses the selected platform default and persists its model attribution', async () => {
      const context = await browser.newContext({ baseURL: baseURL! });
      try {
        const chat = await context.newPage();
        await authenticate(chat, request, baseURL!, member.sub);
        await chat.goto(`/projects/${catalog.project.id}/test-cases`);
        await chat.getByRole('button', { name: /Ask Tessa/ }).click();
        const created = chat.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/ai/sessions`) && response.request().method() === 'POST');
        await chat.getByRole('button', { name: '+ New', exact: true }).click();
        const session = await data<{ id: number }>(await created);
        await chat.getByPlaceholder('Quick help or Workflow request…').fill('Explain the checkout policy.');
        await chat.getByRole('button', { name: 'Send', exact: true }).click();
        await expect(chat.getByText('The E2E product policy requires an eligible customer and a confirmed checkout before an order is accepted.', { exact: true })).toBeVisible();
        const readSaved = () => request.get(`${member.apiURL}/ai/sessions/${session.id}`, { headers: member.headers }).then(response => data<SavedSession>(response));
        await expect.poll(async () => (await readSaved()).messages.filter(message => message.role === 'assistant').map(message => message.usedLlmModelCardId)).toEqual([card!.id]);
        const saved = await readSaved();
        expect(saved.selectedModelCardId).toBeNull();
        expect(saved.messages).toEqual(expect.arrayContaining([expect.objectContaining({ role: 'assistant', usedLlmModelCardId: card!.id })]));
      } finally { await context.close(); }
    });
  } finally {
    if (card) {
      // The public settings API cannot clear a default back to null. Reset only
      // this owned card in the disposable DB, then use the normal deletion API.
      restoreOwnedModelDefault(card.id, before.defaultSystemModelCardId);
      expect((await request.delete(`${endpoint}/${card.id}`, { headers: admin.headers })).ok()).toBeTruthy();
    }
  }
});
