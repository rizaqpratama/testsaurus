import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Item = { id: number; testCaseId: number; parentOutlineId: number | null; outlineIdx: number | null; snapshotTitle: string; snapshotStepsList: unknown[] };

test('J15: author reusable scenario, execute an outline row and preserve its resolved execution steps after reusable edits through UI', async ({ page, request, baseURL, catalog, member }) => {
  await authenticate(page, request, baseURL!, member.sub);
  let reusable: { id: number };
  await test.step('Author a reusable scenario through its UI form', async () => {
    await page.goto(`/projects/${catalog.project.id}/embedded-scenarios/new`);
    await page.getByPlaceholder('Name this reusable scenario...').fill('Authenticate buyer');
    await page.locator('.cm-content[contenteditable=true]').fill('Scenario: Authenticate buyer\n  Given a valid buyer account\n  And the buyer is signed in');
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/embedded-scenarios`) && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create Scenario', exact: true }).click();
    reusable = await data(await created);
    await page.waitForURL(`**/embedded-scenarios/${reusable.id}`);
  });
  // This case is a prerequisite for testing the browser selection and execution of a reference.
  const outlined = await data<{ id: number }>(await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers, data: {
    title: 'Checkout by payment method', content: 'Scenario Outline: checkout with <method>\n  Given a checkout basket\n  When call("Authenticate buyer")\n  And I pay with <method>\n  Then checkout is <result>\n  Examples:\n    | method | result   |\n    | card   | accepted |\n    | wallet | accepted |',
  } }));
  const missing = await data<{ id: number }>(await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, { headers: member.headers, data: {
    title: 'Missing reusable reference remains explicit', content: 'Scenario: missing reference\n Given a checkout basket\n When call("Unavailable reusable fixture")\n Then inspect the unresolved call',
  } }));
  let run: { id: number; items: Item[] };
  let row: Item;
  await test.step('Create a manual run in UI and expand the outline into both executable examples', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-runs/new`);
    await page.getByTestId('test-run-type-manual').click();
    await page.getByTestId('test-run-form-name').fill('Reusable outline wallet execution');
    const toggle = page.getByTestId(`testcase-selector-folder-${catalog.folder.id}-toggle`);
    if (await toggle.getAttribute('aria-label') === 'Expand folder') await toggle.click();
    await page.getByTestId(`testcase-selector-tc-${outlined.id}`).check();
    await page.getByTestId(`testcase-selector-tc-${missing.id}`).check();
    const created = page.waitForResponse(response => response.url().endsWith(`/projects/${catalog.project.id}/test-runs`) && response.request().method() === 'POST');
    await page.getByTestId('test-run-form-submit').click();
    run = await data(await created);
    await page.waitForURL(`**/test-runs/${run.id}`);
    const rows = run.items.filter(item => item.parentOutlineId !== null);
    expect(rows).toHaveLength(2);
    row = rows.find(item => item.outlineIdx === 1)!;
    expect(row).toMatchObject({ outlineIdx: 1, snapshotTitle: 'checkout with wallet' });
  });
  await test.step('Missing reusable references stay visible as unresolved call steps instead of silently disappearing', async () => {
    const item = run.items.find(item => item.testCaseId === missing.id)!;
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${missing.id}?item=${item.id}`);
    await expect(page.getByText('When call("Unavailable reusable fixture")', { exact: true })).toBeVisible();
    await expect(page.getByTestId(`step-status-${item.id}-1-passed`)).toBeVisible();
    await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText('3 steps');
    expect(item.snapshotStepsList).toEqual(expect.arrayContaining([expect.objectContaining({ text: 'When call("Unavailable reusable fixture")' })]));
  });
  const itemURL = () => `/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${outlined.id}?item=${row.id}`;
  await test.step('Browser execution resolves the reusable steps and selected example values', async () => {
    await page.goto(itemURL());
    await expect(page.getByText('Given a valid buyer account', { exact: true })).toBeVisible();
    await expect(page.getByText('And the buyer is signed in', { exact: true })).toBeVisible();
    await expect(page.getByText('And I pay with wallet', { exact: true })).toBeVisible();
    for (let index = 0; index < 5; index++) {
      const saved = page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${row.id}`) && response.request().method() === 'PATCH');
      await page.getByTestId(`step-status-${row.id}-${index}-passed`).click();
      expect((await saved).ok()).toBeTruthy();
    }
    await page.getByTestId(`item-status-${row.id}`).click();
    await page.getByRole('button', { name: 'Passed', exact: true }).click();
    await expect(page.getByTestId(`item-status-${row.id}`)).toContainText('Passed');
  });
  await test.step('Edit the reusable scenario through UI; reloaded execution keeps original resolved steps and evidence', async () => {
    await page.goto(`/projects/${catalog.project.id}/embedded-scenarios/${reusable.id}/edit`);
    await page.locator('.cm-content[contenteditable=true]').fill('Scenario: Authenticate buyer\n  Given a changed buyer identity\n  And the buyer has a new sign-in method');
    const saved = page.waitForResponse(response => response.url().endsWith(`/test-cases/${reusable.id}`) && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Update Scenario', exact: true }).click();
    expect((await saved).ok()).toBeTruthy();
    expect(await data(await request.get(`${member.apiURL}/test-cases/${reusable.id}`, { headers: member.headers }))).toMatchObject({ content: expect.stringContaining('changed buyer identity') });
    await page.goto(itemURL());
    await page.reload();
    await expect(page.getByText('Given a valid buyer account', { exact: true })).toBeVisible();
    await expect(page.getByText('Given a changed buyer identity', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId(`step-progress-${row.id}`)).toHaveText('5/5 steps');
    await expect(page.getByTestId(`item-status-${row.id}`)).toContainText('Passed');
  });
});
