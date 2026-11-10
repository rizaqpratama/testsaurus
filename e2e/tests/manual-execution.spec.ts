import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

type Item = {
  id: number;
  testCaseId: number;
  executionStatus: string;
  snapshotTitle: string;
  snapshotSteps: { rawContent: string };
  snapshotStepsList: Array<{ text: string }>;
  stepStatuses: Array<{ index: number; status: string }> | null;
};
type Run = { id: number; status: string; currentExecution: { id: number }; items: Item[] };
type Summary = { total: number; executed: number; byExecutionStatus: Record<string, number> };

test('J08: Tester records mixed manual outcomes, verifies totals and retains original snapshots after catalog edits', async ({ page, request, baseURL, catalog, member, reader }) => {
  const { apiURL } = member;
  const caseIds = [catalog.testCase.id];
  for (const title of ['Payment declined', 'Payment skipped', 'Payment not executed']) {
    const record = await data<{ id: number }>(await request.post(`${apiURL}/folders/${catalog.folder.id}/test-cases`, {
      headers: member.headers,
      data: { title, content: `Scenario: ${title}\n  Given a cart\n  When I pay\n  Then the result is recorded` },
    }));
    caseIds.push(record.id);
  }
  const suites = await data<Array<{ id: number }>>(await request.get(`${apiURL}/projects/${catalog.project.id}/test-suites`, { headers: member.headers }));
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers,
    data: { name: 'Mixed manual outcomes', executionMode: 'manual', testSuiteId: suites[0].id, testCaseIds: caseIds },
  }));
  const items = caseIds.map(id => {
    const item = run.items.find(item => item.testCaseId === id);
    expect(item).toBeDefined();
    return item!;
  });
  const [passed, failed, skipped, untouched] = items;
  const runURL = `${apiURL}/test-runs/${run.id}`;
  const readRun = () => request.get(runURL, { headers: reader.headers }).then(response => data<Run>(response));
  const readExecution = () => request.get(`${runURL}/executions/${run.currentExecution.id}`, { headers: reader.headers })
    .then(response => data<{ status: string; summary: Summary }>(response));
  const openItem = async (item: Item) => {
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${item.testCaseId}?item=${item.id}`);
    await expect(page.getByTestId(`item-status-${item.id}`)).toBeVisible();
  };
  const setVerdict = async (item: Item, label: string) => {
    const saved = page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${item.id}`) && response.request().method() === 'PATCH');
    await page.getByTestId(`item-status-${item.id}`).click();
    await page.getByRole('button', { name: label, exact: true }).click();
    expect((await saved).ok()).toBeTruthy();
    await expect(page.getByTestId(`item-status-${item.id}`)).toContainText(label);
  };
  const setStep = async (item: Item, index: number, status: string) => {
    const saved = page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${item.id}`) && response.request().method() === 'PATCH');
    await page.getByTestId(`step-status-${item.id}-${index}-${status}`).click();
    expect((await saved).ok()).toBeTruthy();
  };
  await authenticate(page, request, baseURL!, reader.sub);

  await test.step('All-passed step evidence persists without implicitly setting the scenario verdict', async () => {
    await openItem(passed);
    for (let index = 0; index < 3; index++) await setStep(passed, index, 'passed');
    await expect(page.getByTestId(`step-progress-${passed.id}`)).toHaveText('3/3 steps');
    await expect(page.getByTestId(`item-status-${passed.id}`)).toContainText('Not Executed');
    await page.reload();
    await expect(page.getByTestId(`step-progress-${passed.id}`)).toHaveText('3/3 steps');
    await expect(page.getByTestId(`item-status-${passed.id}`)).toContainText('Not Executed');
    const persisted = await readRun();
    expect(persisted.status).toBe('not_started');
    expect(persisted.items.find(item => item.id === passed.id)?.stepStatuses).toMatchObject([
      { index: 0, status: 'passed' }, { index: 1, status: 'passed' }, { index: 2, status: 'passed' },
    ]);
    expect((await readExecution()).summary).toEqual({ total: 4, executed: 0, byExecutionStatus: { not_executed: 4 } });
    await setVerdict(passed, 'Passed');
  });

  await test.step('Tester records failed and skipped outcomes while one case remains untouched', async () => {
    await openItem(failed);
    await setStep(failed, 0, 'failed');
    await setVerdict(failed, 'Failed');
    await page.reload();
    await expect(page.getByTestId(`item-status-${failed.id}`)).toContainText('Failed');
    await expect(page.getByTestId(`step-progress-${failed.id}`)).toHaveText('1/3 steps');
    await openItem(skipped);
    await setStep(skipped, 0, 'skipped');
    await setVerdict(skipped, 'Skipped');
    await page.reload();
    await expect(page.getByTestId(`item-status-${skipped.id}`)).toContainText('Skipped');
    await expect(page.getByTestId(`step-progress-${skipped.id}`)).toHaveText('1/3 steps');
    await openItem(untouched);
    await expect(page.getByTestId(`item-status-${untouched.id}`)).toContainText('Not Executed');
    await expect(page.getByTestId(`step-progress-${untouched.id}`)).toHaveText('3 steps');
  });

  const expectedSummary = { total: 4, executed: 3, byExecutionStatus: { passed: 1, failed: 1, skipped: 1, not_executed: 1 } };
  await test.step('Reloaded result counts and execution summary agree with all four persisted verdicts', async () => {
    const persisted = await readRun();
    expect(persisted.status).toBe('in_progress');
    expect(Object.fromEntries(persisted.items.map(item => [item.testCaseId, item.executionStatus]))).toEqual({
      [passed.testCaseId]: 'passed', [failed.testCaseId]: 'failed', [skipped.testCaseId]: 'skipped', [untouched.testCaseId]: 'not_executed',
    });
    expect(persisted.items.find(item => item.id === failed.id)?.stepStatuses).toMatchObject([{ index: 0, status: 'failed' }]);
    expect(persisted.items.find(item => item.id === skipped.id)?.stepStatuses).toMatchObject([{ index: 0, status: 'skipped' }]);
    expect(persisted.items.find(item => item.id === untouched.id)?.stepStatuses).toBeNull();
    expect(await readExecution()).toMatchObject({ status: 'in_progress', summary: expectedSummary });
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
    await page.reload();
    for (const [status, label] of [['passed', 'Passed'], ['failed', 'Failed'], ['skipped', 'Skipped'], ['not_executed', 'Not Executed']]) {
      await expect(page.getByTestId(`status-filter-${status}`)).toHaveText(`1 ${label}`);
    }
  });

  await test.step('Outcome filters show only matching rows, combine as a union and reset without changing evidence', async () => {
    const before = await readRun();
    const visibleItems = async (expected: Item[]) => {
      for (const item of items) {
        const row = page.getByRole('main').getByTestId(`expand-item-${item.id}`);
        if (expected.some(match => match.id === item.id)) await expect(row).toBeVisible();
        else await expect(row).toHaveCount(0);
      }
    };
    for (const [status, item] of [['passed', passed], ['failed', failed], ['skipped', skipped], ['not_executed', untouched]] as const) {
      const badge = page.getByTestId(`status-filter-${status}`);
      await badge.click();
      await expect(badge).toHaveAttribute('aria-pressed', 'true');
      await visibleItems([item]);
      await expect(page.getByTestId('filter-result-count')).toHaveText('1 of 4 test cases');
      for (const key of ['passed', 'failed', 'skipped', 'not_executed']) await expect(page.getByTestId(`status-filter-${key}`)).toContainText('1 ');
      await page.getByTestId('clear-filters-btn').click();
      await visibleItems(items);
    }
    await page.getByTestId('status-filter-failed').click();
    await page.getByTestId('status-filter-skipped').click();
    await visibleItems([failed, skipped]);
    await expect(page.getByTestId('filter-result-count')).toHaveText('2 of 4 test cases');
    await page.getByTestId('status-filter-failed').click();
    await visibleItems([skipped]);
    await expect(page.getByTestId('filter-result-count')).toHaveText('1 of 4 test cases');
    await page.getByTestId('status-filter-skipped').click();
    await visibleItems(items);
    for (const status of ['passed', 'failed', 'skipped', 'not_executed']) await expect(page.getByTestId(`status-filter-${status}`)).toHaveAttribute('aria-pressed', 'false');
    await page.getByTestId('status-filter-failed').click();
    await page.getByTestId('result-search').fill(passed.snapshotTitle);
    await expect(page.getByTestId('no-filter-matches')).toBeVisible();
    await expect(page.getByTestId('filter-result-count')).toHaveText('0 of 4 test cases');
    await visibleItems([]);
    await page.getByTestId('result-search').fill('');
    await visibleItems([failed]);
    await page.getByTestId('clear-filters-btn').click();
    await visibleItems(items);
    await expect(page.getByTestId('no-filter-matches')).toHaveCount(0);
    await page.reload();
    await visibleItems(items);
    const stable = (item: Item) => ({ id: item.id, verdict: item.executionStatus, steps: item.stepStatuses });
    expect((await readRun()).items.map(stable)).toEqual(before.items.map(stable));
    expect((await readExecution()).summary).toEqual(expectedSummary);
  });

  await test.step('Later catalog edits preserve both executed and untouched snapshots and results', async () => {
    const before = await readRun();
    const frozen = (item: Item) => ({
      id: item.id, snapshotTitle: item.snapshotTitle, snapshotSteps: item.snapshotSteps,
      snapshotStepsList: item.snapshotStepsList, executionStatus: item.executionStatus, stepStatuses: item.stepStatuses,
    });
    for (const item of [passed, untouched]) {
      const title = `Updated catalog ${item.testCaseId}`;
      const content = 'Scenario: changed after run creation\n  Given a different cart\n  Then the new catalog definition is saved';
      await data(await request.patch(`${apiURL}/test-cases/${item.testCaseId}`, { headers: member.headers, data: { title, content } }));
      expect(await data(await request.get(`${apiURL}/test-cases/${item.testCaseId}`, { headers: member.headers }))).toMatchObject({ title, content });
    }
    const after = await readRun();
    expect(after.items.map(frozen)).toEqual(before.items.map(frozen));
    expect((await readExecution()).summary).toEqual(expectedSummary);
    for (const item of [passed, untouched]) {
      await openItem(item);
      await page.reload();
      const main = page.getByRole('main');
      await expect(main.getByText(item.snapshotTitle, { exact: true }).first()).toBeVisible();
      await expect(main.getByText(`Updated catalog ${item.testCaseId}`, { exact: true })).toHaveCount(0);
      await expect(main).toContainText('Given a cart');
      await expect(main).not.toContainText('Given a different cart');
      await expect(page.getByTestId(`step-progress-${item.id}`)).toHaveText(item.id === passed.id ? '3/3 steps' : '3 steps');
      await expect(page.getByTestId(`item-status-${item.id}`)).toContainText(item.id === passed.id ? 'Passed' : 'Not Executed');
    }
  });
});
