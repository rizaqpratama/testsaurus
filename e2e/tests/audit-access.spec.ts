import { test, expect, data } from '../src/catalog-fixture';

type AuditRecord = { entityType: string; entityId: number; projectId: number; action: string; actorId: number | null; actorSub: string | null; diff: Record<string, unknown> };
type ActorRecord = { createdBy: { name: string; email: string | null } | null; updatedBy: { name: string; email: string | null } | null };

test('J19: project audit reader sees the acting member event and outsider is denied', async ({ request, catalog, member, reader, outsider }) => {
  const created = await data<{ id: number; title: string }>(await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers,
    data: { title: 'Audited member change', content: 'Scenario: audit event\n  Given an audit reader' },
  }));
  const logsURL = `${member.apiURL}/projects/${catalog.project.id}/audit-logs`;
  await test.step('Authorized reader identifies the project, action, entity and actor', async () => {
    const result = await data<AuditRecord[]>(await request.get(`${logsURL}?entityType=TestCase&entityId=${created.id}`, { headers: reader.headers }));
    expect(result).toEqual(expect.arrayContaining([expect.objectContaining({
      entityType: 'TestCase', entityId: created.id, projectId: catalog.project.id, action: 'created', actorId: member.user.id, actorSub: member.sub,
    })]));
    const actors = await data<ActorRecord>(await request.get(`${logsURL}/actors?entityType=TestCase&entityId=${created.id}`, { headers: reader.headers }));
    expect(actors.createdBy).toMatchObject({ email: member.sessionUser.email });
  });

  await test.step('Outsider cannot read audit events or actor attribution', async () => {
    expect((await request.get(logsURL, { headers: outsider.headers })).status()).toBe(403);
    expect((await request.get(`${logsURL}/actors?entityType=TestCase&entityId=${created.id}`, { headers: outsider.headers })).status()).toBe(403);
    expect(await data<{ title: string }>(await request.get(`${member.apiURL}/test-cases/${created.id}`, { headers: member.headers }))).toMatchObject({ title: created.title });
  });
});
