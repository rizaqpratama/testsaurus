import { test, expect, data } from '../src/catalog-fixture';

type SavedCase = { id: number; title: string; content: string; isEmbedded?: boolean };
type RunItem = { id: number; testCaseId: number; parentOutlineId: number | null; outlineIdx: number | null; tcRefId: string | null; snapshotTitle: string; snapshotSteps: { rawContent: string } };

test('J15: reusable scenario reference and selected outline example persist in an execution', async ({ request, catalog, member }) => {
  const reusable = await data<SavedCase>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/embedded-scenarios`, {
    headers: member.headers,
    data: { title: 'Authenticate buyer', content: 'Scenario: Authenticate buyer\n  Given a valid buyer account\n  And the buyer is signed in' },
  }));
  const outlined = await data<SavedCase>(await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers,
    data: {
      title: 'Checkout by payment method',
      content: 'Scenario Outline: checkout with <method>\n  Given a checkout basket\n  When call("Authenticate buyer")\n  And I pay with <method>\n  Then checkout is <result>\n  Examples:\n    | method | result   |\n    | card   | accepted |\n    | wallet | accepted |',
    },
  }));
  await test.step('Reusable scenario is listed and the case retains its reference and examples', async () => {
    const definitions = await data<SavedCase[]>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/embedded-scenarios`, { headers: member.headers }));
    expect(definitions).toEqual(expect.arrayContaining([expect.objectContaining({ id: reusable.id, title: reusable.title })]));
    expect(await data<SavedCase>(await request.get(`${member.apiURL}/test-cases/${outlined.id}`, { headers: member.headers }))).toMatchObject({
      title: outlined.title,
      content: expect.stringContaining('call("Authenticate buyer")'),
    });
  });

  await test.step('Run saves only the selected wallet row from the outline', async () => {
    const suites = await data<Array<{ id: number }>>(await request.get(`${member.apiURL}/projects/${catalog.project.id}/test-suites`, { headers: member.headers }));
    const run = await data<{ id: number; items: RunItem[] }>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/test-runs`, {
      headers: member.headers,
      data: {
        name: 'Reusable scenario outline selection',
        executionMode: 'manual',
        testSuiteId: suites[0].id,
        testCaseIds: [outlined.id],
        outlineSelections: [{ testCaseId: outlined.id, rowIndexes: [1] }],
      },
    }));
    const parent = run.items.find(item => item.testCaseId === outlined.id && item.parentOutlineId === null)!;
    expect(parent).toBeDefined();
    const rows = run.items.filter(item => item.parentOutlineId === parent.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ outlineIdx: 1, snapshotTitle: 'checkout with wallet', snapshotSteps: { rawContent: expect.stringContaining('When call("Authenticate buyer")') } });
    expect(rows[0].tcRefId).toMatch(/#1$/);
    const persisted = await data<{ items: RunItem[] }>(await request.get(`${member.apiURL}/test-runs/${run.id}`, { headers: member.headers }));
    expect(persisted.items.filter(item => item.parentOutlineId === parent.id)).toEqual(rows);
  });
});
