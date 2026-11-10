import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { parseJobPlan } from '../src/job-plan';
import { test, expect, JOB_ENV } from '../src/github-fixture';

type Created = { id: number; refId: string };
type RunItem = { testCaseId: number; tcRefId: string | null; parentOutlineId: number | null; outlineIdx: number | null };
type Run = { items: RunItem[]; currentExecution: { jobPlanKey: string | null } };

const gherkin = (title: string) => `Scenario: ${title}\n  Given a user\n  When I ${title}\n  Then it works`;
const OUTLINE = 'Scenario Outline: checkout <method>\n  Given a cart\n  When I pay with <method>\n  Then checkout succeeds\n  Examples:\n    | method |\n    | card |\n    | wallet |\n    | voucher |';

test('J47: the dispatched job plan selects exactly the run\'s tcRefIds per job and phase, including Scenario Outline rows', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const create = (title: string, content = gherkin(title)) => request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers, data: { title, content } }).then(response => data<Created>(response));
  const [login, profile, checkout, logout] = [await create('log in'), await create('open profile'), await create('Checkout', OUTLINE), await create('log out')];
  const control = catalog.testCase;
  const env = (parallel: string) => [...JOB_ENV.map(entry => ({ ...entry })), { key: 'NV_QA_PARALLEL', value: parallel }];

  const { run, repo } = await githubRun({
    name: 'J47 plan content',
    testCaseIds: [login.id, profile.id, checkout.id, logout.id, control.id],
    runExtras: { outlineSelections: [{ testCaseId: checkout.id, rowIndexes: [0, 1, 2] }] },
    layout: {
      planKey: 'run-plan',
      // NV_QA_PRIORITY is a retired setting: it may still be sent, but it must not reach CI.
      planEnv: [{ key: 'MAX_PARALLEL', value: '3' }, { key: 'NV_QA_PRIORITY', value: 'P0 or HighPriority' }, { key: 'NV_QA_AUTOMATION_MODE', value: 'web' }],
    },
    jobs: [
      { name: 'Job 1', phase: 'P1', env: env('4'), assignments: [{ testCaseId: login.id }, { testCaseId: profile.id }] },
      { name: 'Job 2', phase: 'P2', env: env('2'), assignments: [{ testCaseId: checkout.id, rowIndexes: [0, 2] }] },
      { name: 'Job 3', phase: 'P2', env: env('4'), assignments: [{ testCaseId: checkout.id, rowIndexes: [1] }, { testCaseId: logout.id }, { testCaseId: control.id }] },
    ],
  });

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
  await page.getByTestId('github-dispatch-btn').click();
  await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();

  const [sent] = (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));
  expect(sent.body.inputs.testsaurusJobConfigKey).toBe('run-plan');
  const plan = parseJobPlan(sent.body.inputs.testsaurusJobConfig);

  // What Testsaurus itself recorded for the run is the source of truth for the refs.
  const items = (await data<Run>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }))).items;
  const refOf = (testCaseId: number, row?: number) => {
    const match = items.find(item => item.testCaseId === testCaseId && (row === undefined ? item.parentOutlineId == null : item.outlineIdx === row));
    expect(match?.tcRefId, `run item for case ${testCaseId}${row === undefined ? '' : ` row ${row}`}`).toBeTruthy();
    return match!.tcRefId!;
  };

  await test.step('The plan carries its key, branch, plan-level env and the phase order', async () => {
    expect(plan).toMatchObject({ name: 'run-plan', branch: 'main', phaseOrder: ['P1', 'P2'] });
    expect(plan.env).toMatchObject({ MAX_PARALLEL: '3', NV_QA_AUTOMATION_MODE: 'web', NV_QA_PROJECT_ID: String(catalog.project.id) });
    expect(plan.env).not.toHaveProperty('NV_QA_PRIORITY');
  });

  await test.step('Each job keeps its phase and job-level env', async () => {
    expect(plan.jobs.map(job => [job.name, job.phase])).toEqual([['Job 1', 'P1'], ['Job 2', 'P2'], ['Job 3', 'P2']]);
    expect(plan.jobs.map(job => job.env.NV_QA_PARALLEL)).toEqual(['4', '2', '4']);
    for (const job of plan.jobs) expect(job.env).toMatchObject({ NV_SYSTEM_ID: 'fixture', NV_QA_TEST_DATA: 'fixture.yaml' });
  });

  await test.step('Each job selects exactly its own tcRefIds, with Scenario Outline rows addressed as REF#row', async () => {
    const rows = [0, 1, 2].map(row => refOf(checkout.id, row));
    expect(rows.every(ref => /#\d+$/.test(ref)), `outline rows ${rows}`).toBe(true);
    const byName = Object.fromEntries(plan.jobs.map(job => [job.name, [...job.refs].sort()]));
    expect(byName).toEqual({
      'Job 1': [refOf(login.id), refOf(profile.id)].sort(),
      'Job 2': [rows[0], rows[2]].sort(),
      'Job 3': [rows[1], refOf(logout.id), refOf(control.id)].sort(),
    });
  });

  await test.step('Across the plan every selected scenario runs once and nothing else is selected', async () => {
    const selected = plan.jobs.flatMap(job => job.refs);
    expect(new Set(selected).size, 'no scenario is selected by two jobs').toBe(selected.length);
    const expectedAll = items.filter(item => item.tcRefId && !(item.parentOutlineId == null && item.outlineIdx == null && item.testCaseId === checkout.id)).map(item => item.tcRefId!);
    expect([...selected].sort()).toEqual([...expectedAll].sort());
  });
});
