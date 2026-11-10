import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect, registerFakeGithubRepo, saveFakeGithubToken } from '../src/github-fixture';

type Run = { currentExecution: { id: number; status: string; githubRunId: string | null } };

test('J44: GitHub rejecting a dispatch or a stop is reported in the UI, releases the build slot and recovers on retry', async ({ page, request, baseURL, catalog, member, githubRun }) => {
  test.setTimeout(120_000);
  const { repo, run } = await githubRun({ name: 'J44 provider rejections' });
  const readRun = () => request.get(`${member.apiURL}/test-runs/${run.id}`, { headers: member.headers }).then(response => data<Run>(response));
  const posts = async (suffix: string) => (await repo.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith(suffix));

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);

  await test.step('A rejected dispatch shows GitHub\'s reason and starts no build', async () => {
    await repo.addRule({ op: 'dispatch', status: 422, message: 'Workflow does not have workflow_dispatch trigger', times: 1 });
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByRole('alert').filter({ hasText: /GitHub workflow dispatch failed.*workflow_dispatch trigger/ })).toBeVisible();
    expect(await posts('/dispatches')).toHaveLength(1);
    expect(await repo.runs()).toHaveLength(0);
    expect((await readRun()).currentExecution.githubRunId).toBeNull();
    // The slot is released, so the same button works again.
    await expect(page.getByTestId('github-dispatch-btn')).toBeEnabled();
  });

  await test.step('Retrying after the provider recovers dispatches exactly one new build and keeps the failed one in history', async () => {
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #2 to GitHub/)).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Execution #1 — Execution failed' })).toBeVisible();
    await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 30_000, intervals: [500, 1000] }).not.toBeNull();
    expect(await repo.runs()).toHaveLength(1);
    expect(await posts('/dispatches')).toHaveLength(2);
  });

  await test.step('A refused cancellation explains the missing permission and keeps the build running', async () => {
    await repo.addRule({ op: 'cancel', status: 403, message: 'Resource not accessible by integration', times: 1 });
    await page.reload();
    await page.getByTestId('github-stop-btn').click();
    await expect(page.getByText('GitHub rejected the cancellation. The token needs Actions write permission.').first()).toBeVisible();
    expect((await readRun()).currentExecution.status).not.toBe('stopping');
    await expect(page.getByTestId('github-stop-btn')).toBeEnabled();
  });

  await test.step('Stopping again once GitHub accepts it reserves the slot until confirmed', async () => {
    await page.getByTestId('github-stop-btn').click();
    await expect(page.getByText(/Stop requested\./)).toBeVisible();
    expect((await readRun()).currentExecution.status).toBe('stopping');
    expect((await posts('/cancel')).filter(entry => !entry.rejected)).toHaveLength(1);
  });
});

test('J45: Plans & Workflows reports why GitHub repositories cannot be listed and recovers on Refresh', async ({ page, request, baseURL, catalog, admin }) => {
  test.setTimeout(120_000);
  const repo = await registerFakeGithubRepo(request);
  try {
    await saveFakeGithubToken(request, admin);
    await data(await request.patch(`${admin.apiURL}/projects/${catalog.project.id}`, { headers: admin.headers, data: { githubRepoOwner: repo.owner } }));
    await authenticate(page, request, baseURL!, admin.sub);

    const listing = async (rule: { status: number; message: string }, shown: string | RegExp) => {
      await repo.addRule({ op: 'repos', ...rule, times: 1 });
      const refreshed = page.waitForResponse(res => res.url().includes('/github/repos'));
      await page.getByRole('button', { name: 'Refresh', exact: true }).click();
      await refreshed;
      await expect(page.getByText(shown).first()).toBeVisible();
    };

    // Let the page's own initial listing finish so it cannot consume the one-shot rule.
    const initialListing = page.waitForResponse(res => res.url().includes('/github/repos'));
    await page.goto(`/projects/${catalog.project.id}/settings/plans-workflows`);
    await initialListing;
    await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
    await test.step('A rejected PAT is reported as a token problem, not a Testsaurus sign-out', async () => {
      await listing({ status: 401, message: 'Bad credentials' }, 'GitHub rejected the PAT. Check its scopes and expiry.');
      await expect(page).toHaveURL(/plans-workflows/);
    });
    await test.step('A rate limit is told apart from a bad token', async () => {
      await listing({ status: 403, message: 'API rate limit exceeded for user ID 1' }, /GitHub API rate limit exceeded\. Try again later\./);
    });
    await test.step('Refreshing after recovery lists the repository again', async () => {
      await page.getByRole('button', { name: 'Refresh', exact: true }).click();
      await expect(page.getByText('GitHub rejected the PAT. Check its scopes and expiry.')).toHaveCount(0);
      await expect(page.getByText(/rate limit exceeded/i)).toHaveCount(0);
      await page.getByRole('combobox').filter({ hasText: 'Select repository…' }).last().click();
      await expect(page.getByRole('option', { name: `${repo.owner}/${repo.repo}` })).toBeVisible();
    });
  } finally {
    await repo.remove();
  }
});
