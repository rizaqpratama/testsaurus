import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { parseJobPlan } from '../src/job-plan';
import { test, expect } from '../src/github-fixture';

type Created = { id: number; refId: string };
type RunItem = { testCaseId: number; tcRefId: string | null; parentOutlineId: number | null; outlineIdx: number | null };
type Layout = { planKey: string; jobs: Array<{ id?: string; name: string; phase: string; env: Array<{ key: string; value: string }>; assignments: Array<{ testCaseId: number; rowIndexes?: number[] }> }> };

const gherkin = (title: string) => `Scenario: ${title}\n  Given a user\n  When I ${title}\n  Then it works`;
const OUTLINE = 'Scenario Outline: checkout <method>\n  Given a cart\n  When I pay with <method>\n  Then checkout succeeds\n  Examples:\n    | method |\n    | card |\n    | wallet |\n    | voucher |';

test('J48: the Phase & job group designer saves exactly the phases, jobs and row-level assignments built in the UI, and they dispatch as designed', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(240_000);
  const { apiURL } = member;
  const project = catalog.project.id;
  const make = (title: string, content = gherkin(title)) => request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers, data: { title, content } }).then(response => data<Created>(response));
  const [login, profile, checkout, logout] = [await make('log in'), await make('open profile'), await make('Checkout', OUTLINE), await make('log out')];
  // Prepares the token, owner and workflow; the run it also creates is not used.
  const { repo } = await githubRun({ name: 'J48 designer fixture' });

  await authenticate(page, request, baseURL!, member.sub);
  let runId: number;

  await test.step('Select cases and Scenario Outline rows for a new automated run', async () => {
    await page.goto(`/projects/${project}/test-runs`);
    await page.getByRole('button', { name: 'New Test Run', exact: true }).click();
    await page.getByTestId('test-run-type-automated').click();
    await page.getByTestId('test-run-form-name').fill('J48 designer run');
    await page.getByRole('combobox', { name: 'Workflow', exact: true }).click();
    await page.getByRole('option', { name: /Fixture workflow/ }).click();
    await page.getByTestId('test-run-form-branch').fill('main');
    await page.getByTestId('test-run-form-next').click();
    const folder = page.getByTestId(`testcase-selector-folder-${catalog.folder.id}-toggle`);
    if (await folder.getAttribute('aria-label') === 'Expand folder') await folder.click();
    for (const id of [login.id, profile.id, logout.id]) await page.getByTestId(`testcase-selector-tc-${id}`).check();
    await page.getByTestId(`testcase-selector-outline-${checkout.id}-toggle`).click();
    for (const row of [0, 1, 2]) await page.getByTestId(`testcase-selector-row-${checkout.id}-${row}`).check();
    await page.getByTestId('test-run-form-next-layout').click();
    await expect(page.getByTestId('execution-layout-unassigned-count')).toBeVisible();
  });

  await test.step('Design 3 jobs in 2 phases: set names, phases and required env in the browser', async () => {
    await page.getByPlaceholder('regression-api').fill('designer-plan');
    await page.getByTestId('execution-layout-add-job').click();
    await page.getByTestId('execution-layout-add-job').click();
    for (const [index, name] of ['Smoke job', 'Web job', 'Pay job'].entries()) {
      await page.getByTestId(`execution-layout-job-${index}`).getByPlaceholder('Job name').fill(name);
    }
    // Phases are changed through the per-job select once the names are final.
    await page.getByRole('combobox', { name: 'Phase for Smoke job' }).click();
    await page.getByRole('option', { name: 'P0', exact: true }).click();
    for (const name of ['Web job', 'Pay job']) {
      await page.getByRole('combobox', { name: `Phase for ${name}` }).click();
      await page.getByRole('option', { name: 'P1', exact: true }).click();
    }
    for (const name of ['Smoke job', 'Web job', 'Pay job']) {
      await page.getByRole('textbox', { name: `${name}: NV_SYSTEM_ID`, exact: true }).fill('designer');
    }
    for (let index = 0; index < 3; index++) {
      const job = page.getByTestId(`execution-layout-job-${index}`);
      await job.getByRole('button', { name: 'Enter manually', exact: true }).click();
      await job.getByTestId('execution-layout-test-data-input').fill('designer.yaml');
    }
  });

  await test.step('Assign plain scenarios and split the outline rows across two jobs', async () => {
    const assign = async (jobIndex: number, slots: string[]) => {
      await page.getByTestId(`execution-layout-manage-job-${jobIndex}`).click();
      const dialog = page.getByTestId('execution-layout-assignment-dialog');
      for (const slot of slots) await dialog.getByTestId(`execution-layout-slot-${slot}`).check();
      // Opened from a job, the dialog targets that job; moves are staged until Save.
      await dialog.getByTestId('execution-layout-assign-selected').click();
      await dialog.getByTestId('execution-layout-assignment-save').click();
      await expect(dialog).not.toBeVisible();
    };
    await assign(0, [`${login.id}:scenario`, `${profile.id}:scenario`]);
    await assign(1, [`${checkout.id}:0`, `${checkout.id}:2`]);
    await assign(2, [`${checkout.id}:1`, `${logout.id}:scenario`]);
    await expect(page.getByTestId('execution-layout-unassigned-count')).toContainText('0');
  });

  await test.step('Create the run and read back the saved layout', async () => {
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${project}/test-runs`) && response.request().method() === 'POST');
    await page.getByTestId('test-run-form-submit').click();
    const body = await data<{ id: number }>(await created);
    runId = body.id;
    await page.waitForURL(`**/test-runs/${runId}`);
  });

  const readLayout = async () => (await data<{ executionLayout: Layout }>(await request.get(`${apiURL}/test-runs/${runId}/automation-configuration`, { headers: member.headers }))).executionLayout;
  const summary = (layout: Layout) => layout.jobs.map(job => ({
    name: job.name, phase: job.phase,
    assignments: job.assignments.map(a => `${a.testCaseId}${a.rowIndexes?.length ? `#${[...a.rowIndexes].sort().join(',')}` : ''}`).sort(),
  }));

  await test.step('The saved layout equals what was designed, row splits included', async () => {
    const layout = await readLayout();
    expect(layout.planKey).toBe('designer-plan');
    expect(summary(layout)).toEqual([
      { name: 'Smoke job', phase: 'P0', assignments: [String(login.id), String(profile.id)].sort() },
      { name: 'Web job', phase: 'P1', assignments: [`${checkout.id}#0,2`] },
      { name: 'Pay job', phase: 'P1', assignments: [`${checkout.id}#1`, String(logout.id)].sort() },
    ]);
  });

  await test.step('Move a job to another phase from the settings editor and save it', async () => {
    await page.goto(`/projects/${project}/test-runs/${runId}/settings`);
    await page.getByRole('button', { name: 'Edit settings', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit next execution settings', exact: true });
    await dialog.getByRole('combobox', { name: 'Phase for Pay job' }).click();
    await page.getByRole('option', { name: 'P2', exact: true }).click();
    const saved = page.waitForResponse(response => response.url().endsWith(`/test-runs/${runId}/automation-configuration`) && response.request().method() === 'PATCH');
    await dialog.getByRole('button', { name: 'Save next execution', exact: true }).click();
    expect((await saved).ok()).toBeTruthy();
    await expect(dialog).not.toBeVisible();
    await page.reload();
    expect(summary(await readLayout()).map(job => [job.name, job.phase])).toEqual([['Smoke job', 'P0'], ['Web job', 'P1'], ['Pay job', 'P2']]);
  });

  await test.step('The dispatched plan matches the designed phases, jobs and the run\'s own tcRefIds', async () => {
    await page.goto(`/projects/${project}/test-runs/${runId}`);
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
    const sent = (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches')).at(-1)!;
    expect(sent.body.inputs.testsaurusJobConfigKey).toBe('designer-plan');
    const plan = parseJobPlan(sent.body.inputs.testsaurusJobConfig);
    const items = (await data<{ items: RunItem[] }>(await request.get(`${apiURL}/test-runs/${runId}`, { headers: member.headers }))).items;
    const refOf = (testCaseId: number, row?: number) => {
      const match = items.find(item => item.testCaseId === testCaseId && (row === undefined ? item.parentOutlineId == null : item.outlineIdx === row));
      expect(match?.tcRefId, `run item for case ${testCaseId}`).toBeTruthy();
      return match!.tcRefId!;
    };
    expect(plan).toMatchObject({ name: 'designer-plan', phaseOrder: ['P0', 'P1', 'P2'] });
    expect(plan.jobs.map(job => [job.name, job.phase])).toEqual([['Smoke job', 'P0'], ['Web job', 'P1'], ['Pay job', 'P2']]);
    expect(Object.fromEntries(plan.jobs.map(job => [job.name, [...job.refs].sort()]))).toEqual({
      'Smoke job': [refOf(login.id), refOf(profile.id)].sort(),
      'Web job': [refOf(checkout.id, 0), refOf(checkout.id, 2)].sort(),
      'Pay job': [refOf(checkout.id, 1), refOf(logout.id)].sort(),
    });
  });
});
