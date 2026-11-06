import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { FAKE_GITHUB_TOKEN, prepareDispatchableRun, registerFakeGithubRepo, type FakeGithubRepo } from '../src/github-fixture';

let repo: FakeGithubRepo | undefined;
test.afterEach(async () => { await repo?.remove(); repo = undefined; });

test('J21: GitHub PAT is connected in Settings → Integrations, drives dispatch, and disconnecting stops dispatch', async ({ page, request, baseURL, catalog, admin, member }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  repo = await registerFakeGithubRepo(request);
  const { run } = await prepareDispatchableRun(request, {
    admin, dispatcher: member, projectId: catalog.project.id, repo, testCaseIds: [catalog.testCase.id], name: 'J21 settings token', saveToken: false,
  });
  const hasToken = async () => (await data<{ hasGithubToken: boolean }>(await request.get(`${apiURL}/users/me`, { headers: member.headers }))).hasGithubToken;
  const tokenField = () => page.getByPlaceholder(/Paste a classic or fine-grained GitHub PAT here|\*{16}/);
  const githubCard = () => tokenField().locator('xpath=ancestor::div[contains(@class,"gap-5")][1]');

  await authenticate(page, request, baseURL!, member.sub);

  await test.step('Without a token, dispatch is refused with guidance and nothing reaches GitHub', async () => {
    const refused = await request.post(`${apiURL}/test-runs/${run.id}/github/dispatch`, { headers: member.headers });
    expect(refused.status()).toBe(400);
    expect(JSON.stringify(await refused.json())).toContain('GitHub Personal Access Token is not configured');
    expect(await repo!.requests()).toHaveLength(0);
  });

  await test.step('Settings requires a token, then saves it, shows Connected and never echoes it back', async () => {
    await page.goto('/settings/integrations');
    await expect(githubCard()).toContainText('Not configured');
    await githubCard().getByRole('button', { name: 'Save', exact: true }).click();
    await expect(githubCard()).toContainText('Personal Access Token is required.');
    expect(await hasToken()).toBe(false);

    await tokenField().fill(FAKE_GITHUB_TOKEN);
    await githubCard().getByRole('button', { name: 'Save', exact: true }).click();
    await expect(githubCard()).toContainText('Settings saved.');
    await expect(githubCard()).toContainText('Connected');
    await expect(tokenField()).toHaveValue('');
    await page.reload();
    await expect(githubCard()).toContainText('Connected');
    await expect(tokenField()).toHaveAttribute('placeholder', /^\*+$/);
    expect(await page.content()).not.toContain(FAKE_GITHUB_TOKEN);
    expect(await hasToken()).toBe(true);
  });

  await test.step('The saved token is the one dispatch presents to GitHub', async () => {
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}`);
    await page.getByTestId('github-dispatch-btn').click();
    await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
    const dispatches = (await repo!.requests()).filter(entry => entry.method === 'POST' && entry.path.endsWith('/dispatches'));
    expect(dispatches).toHaveLength(1);
    expect(dispatches[0].authorized).toBe(true);
    // No request may have been rejected for bad credentials.
    expect((await repo!.requests()).filter(entry => entry.rejected === 'unauthorized')).toHaveLength(0);
  });

  await test.step('Disconnect removes the token and later dispatch is refused without a provider call', async () => {
    await page.goto('/settings/integrations');
    await githubCard().getByRole('button', { name: 'Disconnect' }).click();
    await expect(githubCard()).toContainText('Not configured');
    await page.reload();
    await expect(githubCard()).toContainText('Not configured');
    expect(await hasToken()).toBe(false);
    const before = (await repo!.requests()).length;
    const refused = await request.post(`${apiURL}/test-runs/${run.id}/github/dispatch`, { headers: member.headers });
    expect(refused.status()).toBe(400);
    expect((await repo!.requests()).length).toBe(before);
  });
});
