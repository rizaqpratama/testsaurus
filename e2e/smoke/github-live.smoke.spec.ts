import { randomUUID } from 'node:crypto';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';

// Live GitHub smoke. Dispatches the smoke-only branch copy of the workflow through the
// Testsaurus UI, proves GitHub received exactly that dispatch, stops it from the UI, and
// deletes only the runs this invocation created (matched by a unique marker in the run
// name). Credentials come from the gitignored e2e/.env.smoke and are never logged.
//
// SAFETY: the target branch must start with `e2e/` and its run-test.yml must carry the
// BRANCH-ONLY OVERRIDE banner. A dispatch against the real workflow would start real QA jobs.
const env = (key: string) => process.env[key]?.trim() ?? '';
const PAT = env('SMOKE_GITHUB_PAT');
const OWNER = env('SMOKE_GITHUB_OWNER');
const REPO = env('SMOKE_GITHUB_REPO');
const WORKFLOW = env('SMOKE_GITHUB_WORKFLOW');
const BRANCH = env('SMOKE_GITHUB_BRANCH');

test.skip(!PAT || !OWNER || !REPO || !WORKFLOW || !BRANCH, 'SMOKE_GITHUB_PAT, _OWNER, _REPO, _WORKFLOW and _BRANCH are required');

type GhRun = { id: number; status: string; conclusion: string | null; display_title: string; head_branch: string; event: string; run_attempt: number };
type Execution = { id: number; status: string; githubRunId: string | null; branch: string | null };
type Run = { id: number; currentExecution: Execution };

const gh = (route: string, init: RequestInit = {}) => fetch(`https://api.github.com/repos/${OWNER}/${REPO}${route}`, {
  ...init,
  headers: { Authorization: `Bearer ${PAT}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(init.headers as Record<string, string> | undefined) },
});

async function ownedRuns(marker: string): Promise<GhRun[]> {
  const response = await gh(`/actions/workflows/${encodeURIComponent(WORKFLOW)}/runs?branch=${encodeURIComponent(BRANCH)}&per_page=50`);
  expect(response.status, 'Listing workflow runs').toBe(200);
  const body = await response.json() as { workflow_runs: GhRun[] };
  return body.workflow_runs.filter(run => run.display_title.includes(marker));
}

test('GitHub live smoke: dispatch the smoke branch from the UI, verify GitHub received it, stop it, and delete only the runs created', async ({ page, request, baseURL, catalog, admin, member }) => {
  test.setTimeout(240_000);
  const marker = `E2E-SMOKE-${randomUUID().slice(0, 8)}`;
  const runName = `GitHub live smoke ${marker}`;
  const created = new Set<number>();
  let failure: unknown;

  try {
    await test.step('Preflight: the branch is a smoke-only branch and the PAT can read, dispatch and delete runs', async () => {
      expect(BRANCH.startsWith('e2e/'), `Refusing to dispatch against "${BRANCH}": smoke branches must start with e2e/`).toBe(true);
      const repo = await gh('');
      expect(repo.status, `Reading ${OWNER}/${REPO}`).toBe(200);
      const file = await gh(`/contents/.github/workflows/${encodeURIComponent(WORKFLOW)}?ref=${encodeURIComponent(BRANCH)}`);
      expect(file.status, `Reading ${WORKFLOW} on ${BRANCH}`).toBe(200);
      const text = Buffer.from(((await file.json()) as { content: string }).content, 'base64').toString('utf8');
      expect(text, `${WORKFLOW} on ${BRANCH} must be the branch-only smoke override`).toContain('BRANCH-ONLY OVERRIDE');
      expect(text, 'The smoke override must not use self-hosted runners').not.toMatch(/runs-on:.*self-hosted/);
    });

    const project = catalog.project.id;
    const suites = await data<Array<{ id: number }>>(await request.get(`${admin.apiURL}/projects/${project}/test-suites`, { headers: admin.headers }));
    await data(await request.patch(`${admin.apiURL}/projects/${project}`, { headers: admin.headers, data: { githubRepoOwner: OWNER } }));
    const workflow = await data<{ id: number }>(await request.post(`${admin.apiURL}/projects/${project}/test-suites/${suites[0].id}/workflows`, {
      headers: admin.headers, data: { name: 'Live smoke workflow', workflowFile: WORKFLOW, githubRepoName: REPO, defaultBranch: BRANCH, isDefault: true },
    }));
    const run = await data<Run>(await request.post(`${member.apiURL}/projects/${project}/test-runs`, {
      headers: member.headers,
      data: {
        name: runName, executionMode: 'automated', testCaseIds: [catalog.testCase.id], testSuiteId: suites[0].id, testSuiteWorkflowId: workflow.id, branch: BRANCH,
        executionLayout: { planKey: 'live-smoke', planEnv: [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }], jobs: [{ name: 'Smoke job', phase: 'P0', env: [{ key: 'NV_SYSTEM_ID', value: 'smoke' }, { key: 'NV_QA_TEST_DATA', value: 'smoke.yaml' }], assignments: [{ testCaseId: catalog.testCase.id }] }] },
      },
    }));
    const readRun = () => request.get(`${member.apiURL}/test-runs/${run.id}`, { headers: member.headers }).then(response => data<Run>(response));

    await authenticate(page, request, baseURL!, member.sub);

    await test.step('The PAT is connected from Settings → Integrations', async () => {
      await page.goto('/settings/integrations');
      const field = page.getByPlaceholder(/Paste a classic or fine-grained GitHub PAT here|\*{16}/);
      const card = field.locator('xpath=ancestor::div[contains(@class,"gap-5")][1]');
      await field.fill(PAT);
      await card.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(card).toContainText('Settings saved.');
      await expect(card).toContainText('Connected');
      expect(await page.content()).not.toContain(PAT);
    });

    await test.step('Dispatch from the run page reaches GitHub on the smoke branch with the right inputs', async () => {
      await page.goto(`/projects/${project}/test-runs/${run.id}`);
      await page.getByTestId('github-dispatch-btn').click();
      await expect(page.getByText(/Dispatched Execution #1 to GitHub/)).toBeVisible();
      // Correlation to the real workflow run can lag GitHub's own bookkeeping.
      await expect.poll(async () => (await readRun()).currentExecution.githubRunId, { timeout: 90_000, intervals: [1000, 2000, 3000] }).not.toBeNull();
      const execution = (await readRun()).currentExecution;
      created.add(Number(execution.githubRunId));
      const mine = await ownedRuns(marker);
      for (const found of mine) created.add(found.id);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({ id: Number(execution.githubRunId), head_branch: BRANCH, event: 'workflow_dispatch' });
      expect(mine[0].display_title).toContain(runName);
    });

    await test.step('Stopping from the UI cancels the real GitHub run and frees the build', async () => {
      await page.reload();
      await page.getByTestId('github-stop-btn').click();
      await expect(page.getByText(/Stop requested\./)).toBeVisible();
      await expect.poll(async () => (await ownedRuns(marker))[0]?.conclusion, { timeout: 90_000, intervals: [2000, 3000] }).toBe('cancelled');
      await expect(page.getByTestId('run-status')).toContainText(/Stopped/, { timeout: 60_000 });
    });
  } catch (error) {
    failure = error;
  }

  // Teardown always runs: cancel anything still active, wait, delete only marker-matched runs, then prove they are gone.
  const problems: string[] = [];
  try {
    for (const found of await ownedRuns(marker)) created.add(found.id);
    for (const id of created) {
      const state = await gh(`/actions/runs/${id}`);
      if (state.status === 404) continue;
      const current = await state.json() as GhRun;
      // Never touch a run that is not ours, even if an id leaked into the ledger.
      if (!current.display_title.includes(marker)) { problems.push(`run ${id} is not owned by this invocation`); continue; }
      if (current.status !== 'completed') await gh(`/actions/runs/${id}/cancel`, { method: 'POST' });
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const poll = await (await gh(`/actions/runs/${id}`)).json() as GhRun;
        if (poll.status === 'completed') break;
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      const removed = await gh(`/actions/runs/${id}`, { method: 'DELETE' });
      if (![204, 404].includes(removed.status)) problems.push(`run ${id} (${removed.status})`);
    }
    if ((await ownedRuns(marker)).length) problems.push('marked run still listed');
  } catch (error) {
    problems.push(`cleanup error: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (failure && problems.length) console.error(`GitHub residue remains for marker ${marker}: ${problems.join('; ')}`);
  if (failure) throw failure;
  expect(problems, `Owned GitHub residue for marker ${marker}`).toEqual([]);
});
