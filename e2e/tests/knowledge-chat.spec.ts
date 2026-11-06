import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type KnowledgeDocument = { id: number; projectId: number; name: string; chunkCount: number; indexedAt: string | null };
type Session = { id: number; messages: Array<{ role: string; content: string; knowledgeReferences?: Array<{ id: number; name: string }> | null }> };
const question = 'Explain the checkout policy from the project knowledge documents.';
const answer = 'The E2E product policy requires an eligible customer and a confirmed checkout before an order is accepted.';

test('J23: upload knowledge, chat, delete and query again through UI with project-isolated retrieval', async ({ page, request, baseURL, catalog, otherCatalog, admin, member, outsider }) => {
  const { apiURL } = member;
  const foreign = await data<KnowledgeDocument>(await request.post(`${apiURL}/projects/${otherCatalog.project.id}/knowledge/upload`, {
    headers: admin.headers, multipart: { name: 'Foreign checkout policy sentinel', file: { name: 'foreign-policy.txt', mimeType: 'text/plain', buffer: Buffer.from('FOREIGN_ONLY_POLICY: checkout requires an enterprise account.') } },
  }));
  const knowledgeURL = `/projects/${catalog.project.id}/knowledge`;
  await authenticate(page, request, baseURL!, member.sub);
  let uploaded: KnowledgeDocument;
  await test.step('Regular editor uploads the local text file through the knowledge form', async () => {
    await page.goto(knowledgeURL);
    await page.getByRole('button', { name: 'Add Document', exact: true }).click();
    await page.getByRole('button', { name: 'Upload file', exact: true }).click();
    await page.getByPlaceholder('e.g. Booking Flow Spec, Payment Rules').fill('Checkout policy fixture');
    await page.locator('input[type=file]').setInputFiles({ name: 'checkout-policy.txt', mimeType: 'text/plain', buffer: Buffer.from('Checkout is accepted only after an eligible customer confirms the basket. This is the project checkout policy.') });
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/knowledge/upload`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Add document', exact: true }).click();
    uploaded = await data<KnowledgeDocument>(await created);
    await page.reload();
    await expect(page.getByRole('link', { name: uploaded.name, exact: true })).toBeVisible();
    expect(uploaded).toMatchObject({ projectId: catalog.project.id, chunkCount: 1 });
    expect(uploaded.indexedAt).toBeTruthy();
    expect((await request.get(`${apiURL}/knowledge/${uploaded.id}`, { headers: outsider.headers })).status()).toBe(403);
  });
  const chatInNewSession = async () => {
    await page.goto(knowledgeURL);
    await page.getByRole('button', { name: /Ask Tessa/ }).click();
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/ai/sessions`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: '+ New', exact: true }).click();
    const session = await data<{ id: number }>(await created);
    await page.getByPlaceholder('Quick help or Workflow request…').fill(question);
    const completed = page.waitForResponse(response => response.url().endsWith(`/ai/sessions/${session.id}/messages/stream`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    expect((await completed).ok()).toBeTruthy();
    await expect(page.getByText(answer, { exact: true })).toBeVisible();
    await expect.poll(async () => {
      const persisted = await data<Session>(await request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: member.headers }));
      return persisted.messages.filter(message => message.role === 'assistant').length;
    }).toBe(1);
    return data<Session>(await request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: member.headers }));
  };
  await test.step('User chats through Tessa and receives a persisted answer citing only this project document', async () => {
    const session = await chatInNewSession();
    const assistant = session.messages.find(message => message.role === 'assistant')!;
    expect(assistant.content).toBe(answer);
    expect(assistant.knowledgeReferences).toEqual([{ id: uploaded.id, name: uploaded.name }]);
    expect(JSON.stringify(session)).not.toContain(foreign.name);
    expect((await request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: outsider.headers })).status()).toBe(403);
  });
  await test.step('Delete through the UI, reload, then query the same topic in a fresh conversation', async () => {
    await page.goto(knowledgeURL);
    const card = page.getByRole('link', { name: uploaded.name, exact: true }).locator('../../..');
    const removed = page.waitForResponse(response => response.url().endsWith(`/knowledge/${uploaded.id}`) && response.request().method() === 'DELETE');
    await card.getByRole('button', { name: 'Delete document', exact: true }).click();
    expect((await removed).ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByRole('link', { name: uploaded.name, exact: true })).toHaveCount(0);
    expect(await data<KnowledgeDocument[]>(await request.get(`${apiURL}/projects/${catalog.project.id}/knowledge`, { headers: member.headers }))).toEqual([]);
    const fresh = await chatInNewSession();
    const assistant = fresh.messages.find(message => message.role === 'assistant')!;
    expect(assistant.knowledgeReferences ?? []).toEqual([]);
    expect(JSON.stringify(fresh)).not.toContain(uploaded.name);
    expect(JSON.stringify(fresh)).not.toContain(foreign.name);
  });
});
