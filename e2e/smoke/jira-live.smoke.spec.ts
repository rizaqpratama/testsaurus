import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { expectedJiraComment, expectedJiraPreview, splitPostedComment } from '../src/jira-comment';

// Live Jira Server/Data Center smoke. Touches ONLY SMOKE_JIRA_ISSUE, creates one
// uniquely marked comment and one small attachment through the Testsaurus UI, and
// deletes only what this invocation created. Credentials are read from the
// gitignored e2e/.env.smoke and are never logged or written to the ledger.
const env = (key: string) => process.env[key]?.trim() ?? '';
const BASE = env('SMOKE_JIRA_BASE_URL').replace(/\/+$/, '');
const PAT = env('SMOKE_JIRA_PAT');
const ISSUE = env('SMOKE_JIRA_ISSUE');
const LEDGER = path.resolve(process.cwd(), '.smoke-ledger.json');

test.skip(!BASE || !PAT || !ISSUE, 'SMOKE_JIRA_BASE_URL, SMOKE_JIRA_PAT and SMOKE_JIRA_ISSUE are required');

type JiraComment = { id: string; body: string };
type JiraAttachment = { id: string; filename: string; content: string };
type Run = { id: number; items: Array<{ id: number }> };

const jira = (route: string, init: RequestInit = {}) => fetch(`${BASE}${route}`, {
  ...init,
  headers: { Authorization: `Bearer ${PAT}`, Accept: 'application/json', ...(init.headers as Record<string, string> | undefined) },
});

async function readIssue() {
  const response = await jira(`/rest/api/2/issue/${encodeURIComponent(ISSUE)}?fields=summary,comment,attachment`);
  expect(response.status, `Reading ${ISSUE}`).toBe(200);
  const body = await response.json() as { fields: { summary: string; comment: { comments: JiraComment[] }; attachment: JiraAttachment[] } };
  return { summary: body.fields.summary, comments: body.fields.comment.comments, attachments: body.fields.attachment ?? [] };
}

test('Jira live smoke: fetch the dedicated issue, deliver marked evidence through the UI, verify by read-back and clean up only owned resources', async ({ page, request, baseURL, catalog, member }) => {
  const marker = `E2E-SMOKE-${randomUUID().slice(0, 8)}`;
  const evidence = Buffer.from(`Testsaurus live smoke ${marker}\nexact bytes ✓\n`);
  const ledger = { issue: ISSUE, marker, comments: [] as string[], attachments: [] as string[] };
  const saveLedger = () => fs.writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
  const baseline = await readIssue();
  const baselineComments = new Set(baseline.comments.map(comment => comment.id));
  const baselineAttachments = new Set(baseline.attachments.map(attachment => attachment.id));
  // Owned = recorded by ID or carrying this invocation's marker, and never in the baseline.
  const discover = async () => {
    const current = await readIssue();
    for (const comment of current.comments) if (comment.body.includes(marker) && !baselineComments.has(comment.id) && !ledger.comments.includes(comment.id)) ledger.comments.push(comment.id);
    for (const attachment of current.attachments) if (attachment.filename.includes(marker) && !baselineAttachments.has(attachment.id) && !ledger.attachments.includes(attachment.id)) ledger.attachments.push(attachment.id);
    saveLedger();
    return current;
  };
  saveLedger();

  let failure: unknown;
  try {
    await test.step('Preflight: the PAT can read, comment and attach on the dedicated issue', async () => {
      const info = await jira('/rest/api/2/serverInfo');
      expect(info.status).toBe(200);
      test.info().annotations.push({ type: 'jira-version', description: String(((await info.json()) as { version?: string }).version ?? 'unknown') });
      const permissions = ['BROWSE_PROJECTS', 'ADD_COMMENTS', 'DELETE_OWN_COMMENTS', 'CREATE_ATTACHMENTS', 'DELETE_OWN_ATTACHMENTS'];
      const response = await jira(`/rest/api/2/mypermissions?issueKey=${encodeURIComponent(ISSUE)}&permissions=${permissions.join(',')}`);
      expect(response.status).toBe(200);
      const granted = (await response.json() as { permissions: Record<string, { havePermission: boolean }> }).permissions;
      expect(permissions.filter(permission => !granted[permission]?.havePermission), 'Missing Jira permissions on the smoke issue').toEqual([]);
    });

    const run = await data<Run>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/test-runs`, {
      headers: member.headers, data: { name: `Jira live smoke ${marker}`, executionMode: 'manual', testCaseIds: [catalog.testCase.id] },
    }));
    const item = run.items[0];
    await data(await request.post(`${member.apiURL}/test-run-items/${item.id}/artifacts`, {
      headers: member.headers, multipart: { file: { name: `${marker}.txt`, mimeType: 'text/plain', buffer: evidence } },
    }));
    await authenticate(page, request, baseURL!, member.sub);

    await test.step('The PAT is connected from Settings → Integrations', async () => {
      await page.goto('/settings/integrations');
      const field = page.getByPlaceholder(/Paste your JIRA PAT here|\*{16}/);
      const card = field.locator('xpath=ancestor::div[contains(@class,"gap-5")][1]');
      await field.fill(PAT);
      await card.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(card).toContainText('Settings saved.');
      await expect(card).toContainText('Connected');
    });

    await test.step('The dedicated issue is fetched through the UI and matches the read-only Jira baseline', async () => {
      await page.goto(`/projects/${catalog.project.id}/folders/${catalog.folder.id}`);
      await page.getByRole('button', { name: 'Actions', exact: true }).click();
      await page.getByRole('button', { name: 'Generate', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: /Generate Test Cases from AC/ });
      await dialog.getByPlaceholder('e.g. PROJ-123').fill(ISSUE);
      await dialog.getByRole('button', { name: 'Fetch', exact: true }).click();
      await expect(dialog).toContainText(baseline.summary);
      await expect(dialog.getByRole('link', { name: /Open in Jira/ })).toHaveAttribute('href', new RegExp(`/browse/${ISSUE}$`));
    });

    await test.step('Evidence is delivered through the UI with the unique marker', async () => {
      await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${catalog.testCase.id}?item=${item.id}`);
      const row = page.getByTestId(`expand-item-${item.id}`).locator('..').locator('..');
      await row.getByTitle(/Post to JIRA|Posted to/).click();
      await page.getByTestId('jira-modal-ticket-id').fill(ISSUE);
      await page.getByTestId('jira-modal-comment').fill(`${marker} live smoke delivery from Testsaurus`);
      await page.getByTestId('jira-modal-submit').click();
      await expect(page.getByTestId('jira-modal-submit')).toHaveCount(0);
    });

    await test.step('Read-back proves the comment and the exact attachment bytes', async () => {
      const current = await discover();
      const comments = current.comments.filter(comment => comment.body.includes(marker));
      expect(comments).toHaveLength(1);
      const attachments = current.attachments.filter(attachment => attachment.filename === `${marker}.txt`);
      expect(attachments).toHaveLength(1);
      const download = await jira(new URL(attachments[0].content).pathname + new URL(attachments[0].content).search);
      expect(download.status).toBe(200);
      expect(Buffer.from(await download.arrayBuffer())).toEqual(evidence);
    });
  } catch (error) {
    failure = error;
  }

  // Teardown always runs: delete only recorded or marker-matched resources, then
  // prove they are gone and that the issue's original content is untouched.
  const problems: string[] = [];
  try {
    await discover();
    for (const id of ledger.comments) {
      const response = await jira(`/rest/api/2/issue/${encodeURIComponent(ISSUE)}/comment/${id}`, { method: 'DELETE' });
      if (![204, 404].includes(response.status)) problems.push(`comment ${id} (${response.status})`);
    }
    for (const id of ledger.attachments) {
      const response = await jira(`/rest/api/2/attachment/${id}`, { method: 'DELETE' });
      if (![204, 404].includes(response.status)) problems.push(`attachment ${id} (${response.status})`);
    }
    const after = await readIssue();
    for (const comment of after.comments) if (ledger.comments.includes(comment.id)) problems.push(`comment ${comment.id} still present`);
    for (const attachment of after.attachments) if (ledger.attachments.includes(attachment.id)) problems.push(`attachment ${attachment.id} still present`);
    for (const id of baselineComments) if (!after.comments.some(comment => comment.id === id)) problems.push(`baseline comment ${id} is missing`);
    for (const id of baselineAttachments) if (!after.attachments.some(attachment => attachment.id === id)) problems.push(`baseline attachment ${id} is missing`);
  } catch (error) {
    problems.push(`cleanup error: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (problems.length === 0) fs.rmSync(LEDGER, { force: true });
  if (failure && problems.length) console.error(`Jira residue remains (recover by ID from ${path.basename(LEDGER)}): ${problems.join('; ')}`);
  if (failure) throw failure;
  expect(problems, `Owned Jira residue; recover by ID from ${path.basename(LEDGER)}`).toEqual([]);
});

test('Jira live content match: the comment pushed from the UI equals the Testsaurus draft, then only that comment is deleted', async ({ page, request, baseURL, catalog, member }) => {
  const marker = `E2E-SMOKE-${randomUUID().slice(0, 8)}`;
  const notes = `Content match ${marker}\nSecond note line.`;
  const baselineIds = new Set((await readIssue()).comments.map(comment => comment.id));
  const owned = async () => (await readIssue()).comments.filter(comment => comment.body.includes(marker) && !baselineIds.has(comment.id));
  const created = await data<{ id: number; refId: string; title: string }>(await request.post(`${member.apiURL}/folders/${catalog.folder.id}/test-cases`, {
    headers: member.headers,
    data: { title: `Live content ${marker}`, content: 'Scenario: live content\n  Given a cart\n  When I pay\n    | method | amount |\n    | card | 10 |\n  Then checkout succeeds' },
  }));
  const run = await data<Run>(await request.post(`${member.apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers, data: { name: `Jira live content ${marker}`, executionMode: 'manual', testCaseIds: [created.id] },
  }));
  const item = run.items[0];
  const steps = ['Given a cart', 'When I pay', 'Then checkout succeeds'];
  const expected = {
    refId: created.refId, title: created.title, verdict: 'failed', notes,
    steps: [
      { text: steps[0], status: 'passed' as const },
      { text: steps[1], status: 'failed' as const, table: [['method', 'amount'], ['card', '10']] },
      { text: steps[2], status: 'skipped' as const },
    ],
  };
  const patched = () => page.waitForResponse(response => response.url().endsWith(`/runs/${run.id}/items/${item.id}`) && response.request().method() === 'PATCH');

  let failure: unknown;
  try {
    await authenticate(page, request, baseURL!, member.sub);
    await page.goto('/settings/integrations');
    const field = page.getByPlaceholder(/Paste your JIRA PAT here|\*{16}/);
    const card = field.locator('xpath=ancestor::div[contains(@class,"gap-5")][1]');
    await field.fill(PAT);
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card).toContainText('Connected');

    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${created.id}?item=${item.id}`);
    const row = page.getByTestId(`expand-item-${item.id}`).locator('..').locator('..');
    for (const [index, status] of (['passed', 'failed', 'skipped'] as const).entries()) {
      const saved = patched();
      await page.getByTestId(`step-status-${item.id}-${index}-${status}`).click();
      expect((await saved).ok()).toBeTruthy();
    }
    const verdict = patched();
    await page.getByTestId(`item-status-${item.id}`).click();
    await page.getByRole('button', { name: 'Failed', exact: true }).click();
    expect((await verdict).ok()).toBeTruthy();
    await row.getByPlaceholder('Add notes…').fill(notes);
    const savedNotes = patched();
    await row.getByPlaceholder('Add notes…').blur();
    expect((await savedNotes).ok()).toBeTruthy();

    await row.getByTitle(/Post to JIRA|Posted to/).click();
    await page.getByTestId('jira-modal-ticket-id').fill(ISSUE);
    const preview = await page.getByTestId('jira-modal-comment').inputValue();
    expect(preview.split('\n')).toEqual(expectedJiraPreview(expected));
    await page.getByTestId('jira-modal-submit').click();
    await expect(page.getByTestId('jira-modal-submit')).toHaveCount(0);

    const [comment, ...extra] = await owned();
    expect(extra, 'exactly one comment carries this run\'s marker').toEqual([]);
    const posted = splitPostedComment(comment.body);
    expect(posted.lines).toEqual(expectedJiraComment(expected));
    expect(posted.footerIsValid, posted.footer).toBe(true);
  } catch (error) {
    failure = error;
  }

  // Delete only comments this run created (marker match, absent from the baseline), then prove it.
  const problems: string[] = [];
  try {
    for (const comment of await owned()) {
      const response = await jira(`/rest/api/2/issue/${encodeURIComponent(ISSUE)}/comment/${comment.id}`, { method: 'DELETE' });
      if (![204, 404].includes(response.status)) problems.push(`comment ${comment.id} (${response.status})`);
    }
    if ((await owned()).length) problems.push('marked comment still present');
    const after = (await readIssue()).comments.map(comment => comment.id);
    for (const id of baselineIds) if (!after.includes(id)) problems.push(`baseline comment ${id} is missing`);
  } catch (error) {
    problems.push(`cleanup error: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (failure && problems.length) console.error(`Jira residue remains: ${problems.join('; ')}`);
  if (failure) throw failure;
  expect(problems, 'Owned Jira residue').toEqual([]);
});
