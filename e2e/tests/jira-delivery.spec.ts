import { data } from '../src/catalog-fixture';
import { authenticate } from '../src/auth-fixture';
import { FAKE_JIRA_TOKEN, saveFakeJiraToken, test, expect } from '../src/jira-fixture';

type Item = { id: number; testCaseId: number; executionStatus: string; jiraTicketId: string | null; jiraCommentId: string | null; jiraPostedAt: string | null };
type Run = { id: number; items: Item[] };

const EVIDENCE = Buffer.from('Jira evidence\nExact receipt bytes ✓\n');
const BINARY = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0xff, 0x0d, 0x0a, 0x2d, 0x2d]);

test('J25: evidence is posted to Jira with exact comment and attachment bytes, failures record nothing, and re-posting is an explicit new delivery', async ({ page, request, baseURL, catalog, member, jiraIssue }) => {
  test.setTimeout(120_000);
  const { apiURL } = member;
  const issue = await jiraIssue({ summary: 'Delivery target' });
  const run = await data<Run>(await request.post(`${apiURL}/projects/${catalog.project.id}/test-runs`, {
    headers: member.headers, data: { name: 'J25 Jira delivery', executionMode: 'manual', testCaseIds: [catalog.testCase.id] },
  }));
  const item = run.items[0];
  for (const [name, buffer, mimeType] of [['receipt.txt', EVIDENCE, 'text/plain'], ['screenshot.png', BINARY, 'image/png']] as const) {
    await data(await request.post(`${apiURL}/test-run-items/${item.id}/artifacts`, { headers: member.headers, multipart: { file: { name, mimeType, buffer } } }));
  }
  await data(await request.patch(`${apiURL}/runs/${run.id}/items/${item.id}`, { headers: member.headers, data: { executionStatus: 'failed' } }));
  const readItem = async () => (await data<Run>(await request.get(`${apiURL}/test-runs/${run.id}`, { headers: member.headers }))).items.find(record => record.id === item.id)!;

  await authenticate(page, request, baseURL!, member.sub);
  await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${catalog.testCase.id}?item=${item.id}`);
  const row = page.getByTestId(`expand-item-${item.id}`).locator('..').locator('..');
  const openModal = async (ticket: string) => {
    await row.getByTitle(/Post to JIRA|Posted to/).click();
    await page.getByTestId('jira-modal-ticket-id').fill(ticket);
    await page.getByTestId('jira-modal-submit').click();
  };

  await test.step('Without a Jira PAT the modal points to Settings and Jira receives nothing', async () => {
    await openModal(issue.key);
    await expect(page.getByText('JIRA token not configured. Go to Settings → Integrations to add your Personal Access Token.')).toBeVisible();
    expect(await issue.requests()).toHaveLength(0);
    await page.getByTestId('jira-modal-cancel').click();
  });

  await test.step('The Jira PAT is saved from Settings → Integrations', async () => {
    await page.goto('/settings/integrations');
    // The placeholder turns into asterisks once a token is saved, so match both.
    const token = page.getByPlaceholder(/Paste your JIRA PAT here|\*{16}/);
    const card = token.locator('xpath=ancestor::div[contains(@class,"gap-5")][1]');
    await token.fill(FAKE_JIRA_TOKEN);
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(card).toContainText('Settings saved.');
    await expect(card).toContainText('Connected');
    expect(await page.content()).not.toContain(FAKE_JIRA_TOKEN);
    await page.goto(`/projects/${catalog.project.id}/test-runs/${run.id}/test-cases/${catalog.testCase.id}?item=${item.id}`);
  });

  await test.step('A missing ticket is reported and nothing is recorded on the item', async () => {
    await openModal('NOPE-404');
    await expect(page.getByText('Jira ticket NOPE-404 not found')).toBeVisible();
    expect(await readItem()).toMatchObject({ jiraTicketId: null, jiraCommentId: null, jiraPostedAt: null });
    expect(await issue.requests()).toHaveLength(0);
    await page.getByTestId('jira-modal-cancel').click();
  });

  let firstCommentId: string;
  await test.step('Posting delivers the exact attachments before one comment naming the case and status', async () => {
    await openModal(issue.key);
    await expect(page.getByTestId('jira-modal-submit')).toHaveCount(0);
    await expect(row.getByTitle(new RegExp(`Posted to ${issue.key}`))).toBeVisible();
    const after = await issue.record();
    expect(after.fields.attachment.map(attachment => attachment.filename).sort()).toEqual(['receipt.txt', 'screenshot.png']);
    for (const attachment of after.fields.attachment) {
      expect(await issue.attachmentBytes(attachment.id)).toEqual(attachment.filename === 'receipt.txt' ? EVIDENCE : BINARY);
    }
    expect(after.fields.comment.comments).toHaveLength(1);
    const [comment] = after.fields.comment.comments;
    firstCommentId = comment.id;
    expect(comment.body).toContain(catalog.testCase.title);
    expect(comment.body).toContain('Status: *FAILED*');
    const writes = (await issue.requests()).filter(entry => entry.method === 'POST');
    expect(writes.every(entry => entry.authorized)).toBe(true);
    // Files go up first so the comment can reference them.
    expect(writes.map(entry => entry.path.split('/').pop())).toEqual(['attachments', 'attachments', 'comment']);
    expect(await readItem()).toMatchObject({ jiraTicketId: issue.key, jiraCommentId: comment.id });
    expect((await readItem()).jiraPostedAt).not.toBeNull();
  });

  await test.step('A rejected comment shows the provider failure and leaves the saved delivery untouched', async () => {
    await issue.addRule({ op: 'comment', status: 500, message: 'Jira is unavailable', times: 1 });
    await openModal(issue.key);
    await expect(page.getByText(/Failed to post Jira comment/)).toBeVisible();
    expect(await readItem()).toMatchObject({ jiraTicketId: issue.key, jiraCommentId: firstCommentId });
    expect((await issue.state()).fields.comment.comments).toHaveLength(1);
    await issue.record();
    await page.getByTestId('jira-modal-cancel').click();
  });

  await test.step('Posting again is an explicit new delivery with its own comment', async () => {
    await openModal(issue.key);
    await expect(page.getByTestId('jira-modal-submit')).toHaveCount(0);
    const after = await issue.record();
    expect(after.fields.comment.comments).toHaveLength(2);
    expect((await readItem()).jiraCommentId).not.toBe(firstCommentId);
  });
});
