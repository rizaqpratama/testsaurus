import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect, JOB_ENV } from '../src/github-fixture';

type Created = { id: number; refId: string };
type Run = { currentExecution: { id: number; jobPlanKey: string | null } };

test('J35: a multi-job, multi-phase plan dispatches every phase in order with each job holding only its own cases', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const create = (title: string) => request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers, data: { title, content: `Scenario: ${title}\n  Given a cart\n  When I pay\n  Then ${title} succeeds` },
  }).then(response => data<Created>(response));
  const smoke = (await data<Created>(await request.get(`${apiURL}/test-cases/${catalog.testCase.id}`, { headers: member.headers })));
  const [api, web, mobile] = [await create('API payments'), await create('Web payments'), await create('Mobile payments')];
  const { repo, run } = await githubRun({
    testCaseIds: [smoke.id, api.id, web.id, mobile.id], name: 'J35 phased plan',
    jobs: [
      { name: 'Smoke job', phase: 'P0', env: JOB_ENV, assignments: [{ testCaseId: smoke.id }] },
      { name: 'API job', phase: 'P1', env: JOB_ENV, assignments: [{ testCaseId: api.id }] },
      { name: 'UI job', phase: 'P1', env: JOB_ENV, assignments: [{ testCaseId: web.id }, { testCaseId: mobile.id }] },
    ],
  });

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
  await page.getByTestId('github-dispatch-btn').click();
  await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();

  const [sent] = (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));
  const plan: string = sent.body.inputs.testsaurusJobConfig;
  expect(sent.body.inputs.testsaurusJobConfigKey).toBe('fixture-plan');
  for (const name of ['Smoke job', 'API job', 'UI job']) expect(plan).toContain(name);
  // Phases run in plan order: P1 holds two jobs that run side by side.
  expect(plan).toMatch(/NV_QA_TESTSAURUS_PHASE_ORDER: .*P0.*P1/);
  const jobs = Object.fromEntries(plan.split(/\n\s+- name: /).slice(1).map(block => [
    block.split('\n')[0],
    { phase: /phase: (\w+)/.exec(block)![1], refs: /NV_QA_TESTSAURUS_REFS: (\S+)/.exec(block)![1].split(',').sort() },
  ]));
  // Each job's compiled refs name only its own cases.
  expect(jobs).toEqual({
    'Smoke job': { phase: 'P0', refs: [smoke.refId] },
    'API job': { phase: 'P1', refs: [api.refId] },
    'UI job': { phase: 'P1', refs: [web.refId, mobile.refId].sort() },
  });

  const persisted = await data<Run>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }));
  expect(persisted.currentExecution.jobPlanKey).toBe('fixture-plan');
});
