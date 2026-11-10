import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { test as catalogTest } from './catalog-fixture';

// fake-jira is published on the host; the backend reaches it as fake-jira:3901
// through its system-owned JIRA_BASE_URL. Any Bearer PAT is accepted.
export const FAKE_JIRA_URL = 'http://127.0.0.1:3901';
export const FAKE_JIRA_TOKEN = 'e2e-fixture-jira-pat';

type Actor = { apiURL: string; headers: Record<string, string> };
export type FakeJiraRequest = { method: string; path: string; authorized: boolean; body?: any; rejected?: number | string; filename?: string; size?: number };
export type FakeJiraRule = { op: 'fetch' | 'comment' | 'comment-update' | 'attachment'; status?: number; message?: string; times?: number; filename?: string };
type FakeComment = { id: string; body: string };
type FakeAttachment = { id: string; filename: string; size: number; content: string };
type IssueState = { key: string; fields: { summary: string; description: string; comment: { comments: FakeComment[] }; attachment: FakeAttachment[] }; attachmentContent: Record<string, { filename: string; base64: string }> };

/** Store a sentinel Jira PAT through the product's own integration-settings endpoint. */
export async function saveFakeJiraToken(request: APIRequestContext, actor: Actor) {
  const response = await request.patch(`${actor.apiURL}/users/me/jira-settings`, { headers: actor.headers, data: { jiraToken: FAKE_JIRA_TOKEN } });
  expect(response.ok(), `${response.status()} jira-settings`).toBeTruthy();
}

/**
 * One owned fixture issue. Every comment and attachment a test creates is
 * recorded in a ledger and deleted through the Jira API on teardown, then read
 * back to prove it is gone: the same contract a live-sandbox run must honor.
 */
export function fakeJiraIssue(request: APIRequestContext, key: string) {
  const control = (path: string) => `${FAKE_JIRA_URL}/__control/issues/${encodeURIComponent(key)}${path}`;
  const bearer = { Authorization: `Bearer ${FAKE_JIRA_TOKEN}` };
  const ledger = { comments: new Set<string>(), attachments: new Set<string>() };
  const state = async () => (await (await request.get(control(''))).json()) as IssueState;
  const requests = async () => (await (await request.get(control('/requests'))).json()) as FakeJiraRequest[];
  /** Record everything currently on the issue; call after each action and again before teardown. */
  const record = async () => {
    const current = await state();
    current.fields.comment.comments.forEach(comment => ledger.comments.add(comment.id));
    current.fields.attachment.forEach(attachment => ledger.attachments.add(attachment.id));
    return current;
  };
  return {
    key,
    state,
    requests,
    record,
    addRule: async (rule: FakeJiraRule) => expect((await request.post(control('/rules'), { data: rule })).ok()).toBeTruthy(),
    clearRules: async () => { await request.delete(control('/rules')); },
    attachmentBytes: async (attachmentId: string) => Buffer.from((await state()).attachmentContent[attachmentId].base64, 'base64'),
    async cleanup() {
      await record();
      const failures: string[] = [];
      // Attempt every deletion; an already-absent resource counts as cleaned.
      for (const id of ledger.comments) {
        const response = await request.delete(`${FAKE_JIRA_URL}/rest/api/2/issue/${key}/comment/${id}`, { headers: bearer });
        if (![204, 404].includes(response.status())) failures.push(`comment ${id}: ${response.status()}`);
      }
      for (const id of ledger.attachments) {
        const response = await request.delete(`${FAKE_JIRA_URL}/rest/api/2/attachment/${id}`, { headers: bearer });
        if (![204, 404].includes(response.status())) failures.push(`attachment ${id}: ${response.status()}`);
      }
      const after = await state();
      const leftovers = [
        ...after.fields.comment.comments.filter(comment => ledger.comments.has(comment.id)).map(comment => `comment ${comment.id}`),
        ...after.fields.attachment.filter(attachment => ledger.attachments.has(attachment.id)).map(attachment => `attachment ${attachment.id}`),
      ];
      await request.delete(control(''));
      expect([...failures, ...leftovers], 'Owned Jira resources left behind').toEqual([]);
    },
  };
}

export type FakeJiraIssue = ReturnType<typeof fakeJiraIssue>;

/** `jiraIssue()` registers a uniquely keyed issue and guarantees owned-resource cleanup. */
export const test = catalogTest.extend<{ jiraIssue: (options?: { summary?: string; description?: string }) => Promise<FakeJiraIssue> }>({
  jiraIssue: async ({ request }, use) => {
    const issues: FakeJiraIssue[] = [];
    try {
      await use(async (options = {}) => {
        const key = `J25${randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase()}-1`;
        const registered = await request.post(`${FAKE_JIRA_URL}/__control/issues`, { data: { key, summary: options.summary ?? 'Fixture Jira issue', description: options.description ?? '' } });
        expect(registered.ok(), await registered.text()).toBeTruthy();
        const issue = fakeJiraIssue(request, key);
        issues.push(issue);
        return issue;
      });
    } finally {
      for (const issue of issues) await issue.cleanup();
    }
  },
});

export { expect } from './catalog-fixture';
