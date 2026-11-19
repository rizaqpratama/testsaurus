import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { data, test as catalogTest } from './catalog-fixture';

// fake-github is published on the host; the backend reaches it as fake-github:3905
// only when it presents this exact sentinel token (see github-api-base.ts).
export const FAKE_GITHUB_URL = 'http://127.0.0.1:3905';
export const FAKE_GITHUB_TOKEN = 'e2e-fixture-github-token';
export const FAKE_WORKFLOW_FILE = 'testsaurus.yml';

type Actor = { apiURL: string; headers: Record<string, string>; user: { id: number } };
type RecordWithId = { id: number; name: string };
export type LayoutOptions = { planKey?: string; planEnv?: Array<{ key: string; value: string }>; phases?: Array<{ id: string; name: string }> };
export type LayoutJob = { name: string; phase: string; env: Array<{ key: string; value: string }>; assignments: Array<{ testCaseId: number; rowIndexes?: number[] }>; phaseId?: string };
/** Env a job needs to pass layout validation; spread it into jobs built by a spec. */
export const JOB_ENV = [{ key: 'NV_SYSTEM_ID', value: 'fixture' }, { key: 'NV_QA_TEST_DATA', value: 'fixture.yaml' }];
export type FakeRule = { op: 'dispatch' | 'runs' | 'cancel' | 'rerun' | 'check-run' | 'repos'; status?: number; message?: string; times?: number };
export type FakeRequest = { method: string; path: string; query: Record<string, string>; authorized: boolean; body?: any; rejected?: number | string };
export type FakeRun = { id: number; status: string; conclusion: string | null; run_attempt: number; head_branch: string; display_title: string; inputs: Record<string, string> };

/** Scoped control client for one owned fake repository; every call is isolated by owner/repo. */
export function fakeGithubRepo(request: APIRequestContext, owner: string, repo: string) {
  const scope = `owner=${encodeURIComponent(owner)}&repo=${encodeURIComponent(repo)}`;
  const control = (path: string) => `${FAKE_GITHUB_URL}/__control${path}`;
  const post = async (path: string, body: unknown) => expect((await request.post(control(path), { data: body })).ok()).toBeTruthy();
  const requests = async () => (await (await request.get(control(`/requests?${scope}`))).json()) as FakeRequest[];
  return {
    owner,
    repo,
    requests,
    runs: async () => (await request.get(control(`/runs?${scope}`))).json() as Promise<FakeRun[]>,
    addRule: (rule: FakeRule) => post(`/rules?${scope}`, rule),
    clearRules: async () => { await request.delete(control(`/rules?${scope}`)); },
    addUnrelatedRun: (displayTitle: string, branch?: string) => post(`/unrelated-run?${scope}`, { displayTitle, branch, workflowPath: `.github/workflows/${FAKE_WORKFLOW_FILE}` }),
    setRunState: (runId: number, state: { status?: string; conclusion?: string | null }) => post(`/runs/${runId}/state?${scope}`, state),
    /** Non-GET calls, to prove an unauthorized actor never caused a provider write. */
    writes: async () => (await requests()).filter(entry => entry.method !== 'GET'),
    remove: async () => { await request.delete(control(`/repos?${scope}`)); },
  };
}

export type FakeGithubRepo = ReturnType<typeof fakeGithubRepo>;

/** Register a uniquely named fake repository so parallel journeys never share provider state. */
export async function registerFakeGithubRepo(request: APIRequestContext, options: { branches?: string[] } = {}) {
  const owner = `e2e-${randomUUID().slice(0, 8)}`;
  const repo = 'checkout-tests';
  const registered = await request.post(`${FAKE_GITHUB_URL}/__control/repos`, {
    data: { owner, repo, defaultBranch: 'main', branches: options.branches ?? ['main'], workflows: [`.github/workflows/${FAKE_WORKFLOW_FILE}`] },
  });
  expect(registered.ok(), await registered.text()).toBeTruthy();
  return fakeGithubRepo(request, owner, repo);
}

/** Store the sentinel PAT through the product's own integration-settings endpoint. */
export async function saveFakeGithubToken(request: APIRequestContext, actor: Actor) {
  const response = await request.patch(`${actor.apiURL}/users/me/github-settings`, { headers: actor.headers, data: { githubToken: FAKE_GITHUB_TOKEN } });
  expect(response.ok(), `${response.status()} github-settings`).toBeTruthy();
}

/**
 * Point a project at the fake repo and create an automated run that can be
 * dispatched from the browser: project owner, suite workflow, then a run bound to
 * both with a one-job plan covering `testCaseIds`.
 */
export async function prepareDispatchableRun(
  request: APIRequestContext,
  options: { admin: Actor; dispatcher: Actor; projectId: number; repo: FakeGithubRepo; testCaseIds: number[]; name: string; saveToken?: boolean; jobs?: LayoutJob[]; layout?: LayoutOptions; runExtras?: Record<string, unknown> },
) {
  const { admin, dispatcher, projectId, repo, testCaseIds, name, saveToken = true, jobs, layout, runExtras } = options;
  // Journeys that exercise Settings → Integrations save the token in the browser instead.
  if (saveToken) await saveFakeGithubToken(request, dispatcher);
  await data(await request.patch(`${admin.apiURL}/projects/${projectId}`, { headers: admin.headers, data: { githubRepoOwner: repo.owner } }));
  const suites = await data<RecordWithId[]>(await request.get(`${admin.apiURL}/projects/${projectId}/test-suites`, { headers: admin.headers }));
  const workflow = await data<RecordWithId>(await request.post(`${admin.apiURL}/projects/${projectId}/test-suites/${suites[0].id}/workflows`, {
    headers: admin.headers,
    data: { name: 'Fixture workflow', workflowFile: FAKE_WORKFLOW_FILE, githubRepoName: repo.repo, defaultBranch: 'main', isDefault: true },
  }));
  const run = await data<{ id: number; currentExecution: { id: number } }>(await request.post(`${dispatcher.apiURL}/projects/${projectId}/test-runs`, {
    headers: dispatcher.headers,
    data: {
      name, executionMode: 'automated', testCaseIds, testSuiteId: suites[0].id, testSuiteWorkflowId: workflow.id, branch: 'main', ...runExtras,
      executionLayout: {
        planKey: layout?.planKey ?? 'fixture-plan',
        planEnv: layout?.planEnv ?? [{ key: 'NV_QA_AUTOMATION_MODE', value: 'api' }],
        ...(layout?.phases ? { phases: layout.phases } : {}),
        jobs: jobs ?? [{ name: 'Fixture job', phase: 'P0', env: [...JOB_ENV], assignments: testCaseIds.map(testCaseId => ({ testCaseId })) }],
      },
    },
  }));
  return { run, suiteId: suites[0].id, workflowId: workflow.id };
}

type RunOptions = { testCaseIds?: number[]; name?: string; saveToken?: boolean; jobs?: LayoutJob[]; layout?: LayoutOptions; runExtras?: Record<string, unknown> };
type GithubRunFixture = (options?: RunOptions) => Promise<{ repo: FakeGithubRepo; run: { id: number; currentExecution: { id: number } }; suiteId: number; workflowId: number }>;

/**
 * `githubRun()` registers an owned fake repository and prepares a dispatchable
 * automated run in the test's own project (token, owner, workflow, run), and
 * removes the repository afterwards. Specs start at the browser steps.
 */
export const test = catalogTest.extend<{ githubRun: GithubRunFixture }>({
  githubRun: async ({ request, catalog, admin, member }, use) => {
    const repos: FakeGithubRepo[] = [];
    try {
      await use(async (options = {}) => {
        const repo = await registerFakeGithubRepo(request);
        repos.push(repo);
        const prepared = await prepareDispatchableRun(request, {
          admin, dispatcher: member, projectId: catalog.project.id, repo,
          testCaseIds: options.testCaseIds ?? [catalog.testCase.id], name: options.name ?? 'GitHub fixture run', saveToken: options.saveToken, jobs: options.jobs, layout: options.layout, runExtras: options.runExtras,
        });
        return { repo, ...prepared };
      });
    } finally {
      for (const repo of repos) await repo.remove();
    }
  },
});

export { expect } from './catalog-fixture';
