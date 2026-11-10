import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { test, expect, registerFakeGithubRepo, saveFakeGithubToken, FAKE_WORKFLOW_FILE } from '../src/github-fixture';

type Workflow = { id: number; name: string; workflowFile: string; githubRepoName: string; defaultBranch: string; isDefault: boolean };

test('J42: project owner connects the GitHub owner and manages suite workflows from Plans & Workflows settings', async ({ page, request, baseURL, catalog, admin }) => {
  test.setTimeout(120_000);
  const repo = await registerFakeGithubRepo(request);
  try {
    await saveFakeGithubToken(request, admin);
    const projectId = catalog.project.id;
    const suites = await data<Array<{ id: number }>>(await request.get(`${admin.apiURL}/projects/${projectId}/test-suites`, { headers: admin.headers }));
    const readWorkflows = () => request.get(`${admin.apiURL}/projects/${projectId}/test-suites/${suites[0].id}/workflows`, { headers: admin.headers }).then(response => data<Workflow[]>(response));

    await authenticate(page, request, baseURL!, admin.sub);
    await page.goto(`/projects/${projectId}/settings/plans-workflows`);

    const fillNewWorkflow = async (name: string) => {
      await page.getByRole('combobox').filter({ hasText: 'Select repository…' }).last().click();
      await page.getByRole('option', { name: `${repo.owner}/${repo.repo}` }).click();
      await page.getByPlaceholder('Workflow name').last().fill(name);
      await page.getByRole('combobox').filter({ hasText: /workflow/i }).last().click();
      await page.getByRole('option', { name: new RegExp(FAKE_WORKFLOW_FILE) }).click();
      await page.getByLabel('Set as default').check();
    };

    await test.step('A pasted GitHub URL is saved as the owner and survives a reload', async () => {
      await expect(page.getByText('Save the GitHub owner above first to enable repository selection.')).toBeVisible();
      await page.getByPlaceholder('e.g. https://github.com/my-org or my-org').fill(`https://github.com/${repo.owner}`);
      const saved = page.waitForResponse(res => res.url().endsWith(`/projects/${projectId}`) && res.request().method() === 'PATCH');
      await page.getByRole('button', { name: 'Save', exact: true }).first().click();
      expect((await saved).ok()).toBeTruthy();
      await page.reload();
      await expect(page.getByText('Connected', { exact: true })).toBeVisible();
      await expect(page.getByPlaceholder('e.g. https://github.com/my-org or my-org')).toHaveValue(repo.owner);
    });

    await test.step('Add a default workflow by choosing the repository and workflow file from GitHub', async () => {
      await fillNewWorkflow('Nightly regression');
      const created = page.waitForResponse(res => res.url().endsWith('/workflows') && res.request().method() === 'POST');
      await page.getByRole('button', { name: 'Add Workflow', exact: true }).click();
      expect((await created).ok()).toBeTruthy();
      expect(await readWorkflows()).toEqual([expect.objectContaining({ name: 'Nightly regression', githubRepoName: repo.repo, workflowFile: expect.stringContaining(FAKE_WORKFLOW_FILE), isDefault: true })]);
    });

    await test.step('A second workflow can take over as the default', async () => {
      await fillNewWorkflow('Smoke only');
      const created = page.waitForResponse(res => res.url().endsWith('/workflows') && res.request().method() === 'POST');
      await page.getByRole('button', { name: 'Add Workflow', exact: true }).click();
      expect((await created).ok()).toBeTruthy();
      await expect.poll(async () => (await readWorkflows()).map(workflow => [workflow.name, workflow.isDefault])).toEqual(expect.arrayContaining([['Smoke only', true], ['Nightly regression', false]]));
    });

    await test.step('Deleting a workflow asks first, then removes only that mapping', async () => {
      await page.reload();
      const nightly = page.locator('div.rounded-\\[var\\(--rounded-md\\)\\]').filter({ has: page.locator('input[value="Nightly regression"]') });
      await nightly.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByTestId('confirm-dialog-cancel').click();
      expect(await readWorkflows()).toHaveLength(2);
      await nightly.getByRole('button', { name: 'Delete', exact: true }).click();
      await page.getByTestId('confirm-dialog-confirm').click();
      await expect.poll(async () => (await readWorkflows()).map(workflow => workflow.name)).toEqual(['Smoke only']);
    });
  } finally {
    await repo.remove();
  }
});
