import { test, expect, data } from '../src/catalog-fixture';

type Case = { id: number; title: string; content: string; folderId: number };
type Proposal = { title: string; content: string; priority: 'low' | 'medium' | 'high' | 'critical' };

test('J22: authorized member selects a profile, reviews deterministic proposals, and saves a generated case', async ({ request, catalog, member, reader, outsider }) => {
  const base = `${member.apiURL}/projects/${catalog.project.id}`;
  const profile = await data<{ id: number }>(await request.post(`${base}/generation-profiles`, {
    headers: member.headers,
    data: { name: 'E2E strict BDD', description: 'Deterministic generation profile', content: 'Use concise Given When Then scenarios.' },
  }));
  const casesURL = `${member.apiURL}/folders/${catalog.folder.id}/test-cases`;
  const before = await data<Case[]>(await request.get(casesURL, { headers: member.headers }));

  await test.step('Selected profile and Jira acceptance criteria produce a deterministic proposal without saving it', async () => {
    const generated = await data<{ proposals: Proposal[]; selectedFolderId: number; jiraQualityResult: { readiness: string } }>(await request.post(
      `${base}/ai/generate-from-jira-subgraph`,
      { headers: member.headers, data: { ticketId: 'E2E-123', folderId: catalog.folder.id, profileId: profile.id } },
    ));
    expect(generated.selectedFolderId).toBe(catalog.folder.id);
    expect(generated.jiraQualityResult.readiness).toBe('READY_FOR_TEST_GENERATION');
    expect(generated.proposals).toEqual(expect.arrayContaining([expect.objectContaining({
      title: 'Generated checkout is accepted',
      content: expect.stringContaining('Then the order is accepted'),
    })]));
    expect(await data<Case[]>(await request.get(casesURL, { headers: member.headers }))).toHaveLength(before.length);
  });

  await test.step('Approving the reviewed proposal saves it in the selected project folder', async () => {
    const approved: Proposal = {
      title: 'Generated checkout is accepted',
      content: 'Scenario: generated checkout is accepted\n  Given an eligible customer\n  When the customer confirms checkout\n  Then the order is accepted',
      priority: 'high',
    };
    const saved = await data<Case>(await request.post(casesURL, { headers: member.headers, data: approved }));
    expect(saved).toMatchObject({ ...approved, folderId: catalog.folder.id });
    expect((await request.get(`${member.apiURL}/test-cases/${saved.id}`, { headers: reader.headers })).status()).toBe(200);
    expect((await request.get(`${member.apiURL}/test-cases/${saved.id}`, { headers: outsider.headers })).status()).toBe(403);
  });
});
