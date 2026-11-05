import { test, expect, data } from '../src/catalog-fixture';

type KnowledgeDocument = { id: number; projectId: number; name: string; chunkCount: number; indexedAt: string | null };
type Session = { id: number; projectId: number; messages?: Array<{ id: number; role: string; content: string; knowledgeReferences?: Array<{ id: number; name: string }> | null }> };

function parseEvents(raw: string) {
  return raw.split(/\n\n/).flatMap(block => {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const payload = block.match(/^data: (.+)$/m)?.[1];
    if (!event || !payload) return [];
    return [{ event, envelope: JSON.parse(payload) as { data: Record<string, unknown> } }];
  });
}

test('J23: project knowledge is retrieved in chat, persists, and disappears from retrieval after deletion', async ({ request, catalog, admin, outsider }) => {
  const { apiURL } = admin;
  const content = 'E2E policy: checkout orders are accepted only after the customer confirms the basket and has an eligible account. This deterministic source is used to verify project-scoped retrieval.';
  const uploaded = await data<KnowledgeDocument>(await request.post(`${apiURL}/projects/${catalog.project.id}/knowledge/upload`, {
    headers: admin.headers,
    multipart: { name: 'Checkout policy fixture', description: 'Local deterministic knowledge source', file: { name: 'checkout-policy.txt', mimeType: 'text/plain', buffer: Buffer.from(content) } },
  }));
  const sessionsURL = `${apiURL}/projects/${catalog.project.id}/ai/sessions`;
  const session = await data<Session>(await request.post(sessionsURL, { headers: admin.headers, data: {} }));
  await test.step('Uploaded document becomes a retrieval-ready project knowledge item', async () => {
    expect(uploaded).toMatchObject({ projectId: catalog.project.id, name: 'Checkout policy fixture', chunkCount: 1 });
    expect(uploaded.indexedAt).toBeTruthy();
    expect(await data<KnowledgeDocument[]>(await request.get(sessionsURL.replace('/ai/sessions', '/knowledge'), { headers: admin.headers }))).toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.id, name: uploaded.name })]));
    expect((await request.get(`${apiURL}/knowledge/${uploaded.id}`, { headers: outsider.headers })).status()).toBe(403);
  });

  await test.step('Chat answer completes and records the retrieved document reference', async () => {
    const response = await request.post(`${apiURL}/ai/sessions/${session.id}/messages/stream`, {
      headers: { ...admin.headers, Accept: 'text/event-stream' },
      data: { content: 'Explain the checkout policy from the project knowledge documents.', context: { pathname: `/projects/${catalog.project.id}/knowledge` } },
      timeout: 90_000,
    });
    expect(response.status()).toBe(200);
    const events = parseEvents(await response.text());
    expect(events.some(event => event.event === 'token'), JSON.stringify(events)).toBeTruthy();
    const done = events.find(event => event.event === 'done');
    expect(done).toBeDefined();
    expect(JSON.stringify(done!.envelope.data)).toContain(uploaded.name);
    const persisted = await data<Session>(await request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: admin.headers }));
    expect(persisted.messages?.map(message => message.role)).toEqual(expect.arrayContaining(['user', 'assistant']));
    expect(persisted.messages?.find(message => message.role === 'assistant')?.content).toContain('E2E product policy');
  });

  await test.step('Deleting the document removes its project retrieval reference', async () => {
    expect((await request.delete(`${apiURL}/knowledge/${uploaded.id}`, { headers: admin.headers })).status()).toBe(204);
    expect((await request.get(`${apiURL}/knowledge/${uploaded.id}`, { headers: admin.headers })).status()).toBe(403);
    expect(await data<KnowledgeDocument[]>(await request.get(`${apiURL}/projects/${catalog.project.id}/knowledge`, { headers: admin.headers }))).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.id })]));
    const followup = await request.post(`${apiURL}/ai/sessions/${session.id}/messages/stream`, {
      headers: { ...admin.headers, Accept: 'text/event-stream' },
      data: { content: 'Restate the checkout policy from project knowledge.', context: { pathname: `/projects/${catalog.project.id}/knowledge` } },
      timeout: 90_000,
    });
    expect(followup.status()).toBe(200);
    const done = parseEvents(await followup.text()).find(event => event.event === 'done');
    expect(done).toBeDefined();
    const after = await data<Session>(await request.get(`${apiURL}/ai/sessions/${session.id}`, { headers: admin.headers }));
    const followupAssistant = after.messages?.filter(message => message.role === 'assistant').at(-1);
    expect(followupAssistant?.knowledgeReferences ?? []).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: uploaded.id, name: uploaded.name })]));
  });
});
